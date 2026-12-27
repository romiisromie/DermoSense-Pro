/* UI layer: renders simulator state and handles user actions. */
(function () {
  'use strict';
  const core = window.DermoCore;
  const texts = window.DermoI18n;
  const { createSimulator, SCENARIOS, STEP_MINUTES } = window.DermoSimulator;
  const TICK_MS = 3000;
  const COLORS = { ok: '#00E5FF', warn: '#FFB800', crit: '#FF3366' };
  const LEVEL = { critical: 'crit', warning: 'warn', stable: 'ok' };
  const ORDER = { critical: 0, warning: 1, stable: 2 };

  // localStorage can be blocked (private mode, file://); the app works without it.
  const store = {
    get(key) { try { return localStorage.getItem('dermosense:' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('dermosense:' + key, value); } catch { /* not persisted */ } },
  };

  const sim = createSimulator();
  const state = {
    lang: texts[store.get('lang')] ? store.get('lang') : 'ru',
    selected: 1,
    paused: false,
    query: '',
    checked: false,
    acked: new Set(),
    active: new Map(),
    log: [],
  };

  const $ = (id) => document.getElementById(id);
  const t = (key, vars = {}) =>
    Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), texts[state.lang][key]);
  const local = (field) => (state.lang === 'en' ? field.en : field.ru);
  const years = (n) => {
    if (state.lang !== 'ru') return t('years', { n });
    return `${n} ${{ one: 'год', few: 'года' }[new Intl.PluralRules('ru').select(n)] || 'лет'}`;
  };
  const alertText = (a) => t('a_' + a.code, { v: a.value });
  const time = (date) => date.toLocaleTimeString(state.lang === 'en' ? 'en-GB' : 'ru-RU');

  /** Replaces HTML but keeps keyboard focus on the same logical control. */
  function setHTML(id, html) {
    const el = $(id);
    const key = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    el.innerHTML = html;
    if (key) el.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  // ---------- alerts ----------
  function trackAlerts() {
    const seen = new Map();
    for (const p of sim.patients) {
      for (const alert of core.evaluate(p).alerts) seen.set(`${p.id}:${alert.code}`, { patientId: p.id, alert });
    }
    for (const [key, item] of seen) {
      const before = state.active.get(key);
      const worse = before && before.alert.level === 'warning' && item.alert.level === 'critical';
      if (!before || worse) {
        state.acked.delete(key);
        addLog(item, 'raised');
      }
    }
    for (const [key, item] of state.active) {
      if (seen.has(key)) continue;
      state.acked.delete(key);
      addLog(item, 'resolved');
    }
    state.active = seen;
  }

  function addLog(item, type) {
    state.log.unshift({ ...item, type, at: new Date() });
    state.log.length = Math.min(state.log.length, 100);
  }

  function renderAlerts() {
    const open = [...state.active]
      .filter(([key]) => !state.acked.has(key))
      .sort(([, a], [, b]) => ORDER[a.alert.level] - ORDER[b.alert.level]);
    setHTML('alerts', open.length ? open.map(([key, { patientId, alert }]) => {
      const name = local(sim.find(patientId).name);
      return `<div class="alert-item ${LEVEL[alert.level]}">
        <span><strong>${name}</strong>: ${alertText(alert)}</span>
        <button class="alert-ack" data-key="ack-${key}" data-ack="${key}" aria-label="${t('ackFor', { name })}, ${alertText(alert)}">${t('ack')}</button>
      </div>`;
    }).join('') : `<span class="no-alerts">${t('noAlerts')}</span>`);
    // Announce only changes in critical alerts to screen readers.
    const spoken = open.filter(([, i]) => i.alert.level === 'critical')
      .map(([, i]) => `${local(sim.find(i.patientId).name)}: ${t('a_' + i.alert.code, { v: '' }).replace(/:.*/, '')}`).join('. ');
    if ($('announcer').textContent !== spoken) $('announcer').textContent = spoken;
  }

  // ---------- doctor view ----------
  function renderList() {
    const query = state.query.trim().toLowerCase();
    const rows = sim.patients
      .filter((p) => [p.name.ru, p.name.en, p.location.ru, p.location.en, p.device].join(' ').toLowerCase().includes(query))
      .map((p) => ({ p, status: core.evaluate(p).status }))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status]);

    const mini = (icon, key, value, unit) =>
      `<span class="vital-mini"><span class="vital-mini-label block" title="${t(key)}">${icon}</span><span class="vital-mini-value block ${core.classify(key, value)}">${value}${unit}</span></span>`;

    setHTML('patientList', rows.map(({ p, status }) => {
      const battery = Math.round(p.vitals.battery);
      return `<button class="patient-card ${status}${p.id === state.selected ? ' active' : ''}" data-key="p-${p.id}" data-patient="${p.id}" aria-pressed="${p.id === state.selected}">
        <span class="patient-header">
          <span class="patient-info">
            <span class="status-avatar ${status}" aria-hidden="true">${local(p.name).replace(/[^\p{Lu}]/gu, '')}</span>
            <span><span class="patient-name block">${local(p.name)}</span>
            <span class="patient-age block">${years(p.age)} · ${local(p.location).split(',')[0]}</span></span>
          </span>
          ${status === 'critical' ? '<span class="sos-badge">SOS</span>' : ''}
        </span>
        <span class="patient-vitals">${mini('❤️', 'pulse', p.vitals.pulse, '')}${mini('💧', 'spo2', p.vitals.spo2, '%')}${mini('🌡️', 'temp', p.vitals.temp, '°')}</span>
        <span class="battery-row"><span class="battery-bar"><span class="battery-fill block ${battery > 60 ? 'high' : battery >= 30 ? 'medium' : 'low'}" style="width:${battery}%"></span></span><span class="battery-pct">${battery}%</span></span>
      </button>`;
    }).join('') || `<p class="no-alerts">${t('notFound')}</p>`);
  }

  function chart(title, metric, history, forecast) {
    const W = 360, H = 150, L = 34, R = 8, T = 8, B = 22;
    const ahead = forecast ? forecast.horizonMinutes / STEP_MINUTES : 0;
    const limits = core.THRESHOLDS[metric].warn;
    const values = forecast ? [...history, forecast.value] : history;
    const pad = metric === 'temp' ? 0.4 : 3;
    const min = Math.min(...values) - pad;
    const max = Math.max(...values) + pad;
    const x = (i) => L + (i / (history.length - 1 + ahead)) * (W - L - R);
    const y = (v) => T + ((max - v) / (max - min)) * (H - T - B);
    const digits = metric === 'temp' ? 1 : 0;
    const color = COLORS[core.classify(metric, history.at(-1))];
    const last = history.length - 1;
    const span = Math.round((last * STEP_MINUTES) / 60);

    const grid = [0, 0.5, 1].map((f) => {
      const v = min + (max - min) * f;
      return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.07)"/><text x="${L - 5}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(digits)}</text>`;
    }).join('');
    const limitLines = Object.values(limits).filter((v) => v > min && v < max)
      .map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${COLORS.warn}" stroke-opacity=".5" stroke-dasharray="2 4"/>`).join('');
    const points = history.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    const future = forecast
      ? `<line x1="${x(last)}" y1="${y(history[last])}" x2="${x(last + ahead)}" y2="${y(forecast.value)}" stroke="${color}" stroke-width="2" stroke-dasharray="6 4"/>` : '';
    const hover = history.map((v, i) =>
      `<circle cx="${x(i)}" cy="${y(v)}" r="7" fill="transparent"><title>${v} (−${(last - i) * STEP_MINUTES} min)</title></circle>`).join('');

    return `<div class="chart-container"><h3>${title}</h3>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}: ${history[last]}">
        ${grid}${limitLines}
        <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        ${future}<circle cx="${x(last)}" cy="${y(history[last])}" r="3.5" fill="${color}"/>${hover}
        <text x="${L}" y="${H - 5}">−${span} ${t('hours')}</text>
        <text x="${x(last)}" y="${H - 5}" text-anchor="${forecast ? 'middle' : 'end'}">${t('now')}</text>
      </svg></div>`;
  }

  function renderDetail() {
    const p = sim.find(state.selected);
    const { status, alerts, forecast } = core.evaluate(p);
    const v = p.vitals;
    const battery = Math.round(v.battery);
    const irregular = core.analyseRhythm(p.rr).irregular;

    const vital = (icon, key, unit) => {
      const level = core.classify(key, v[key]);
      return `<div class="vital-card${level === 'crit' ? ' critical-card' : ''}">
        <span class="vital-icon" aria-hidden="true">${icon}</span><div class="vital-label">${t(key)}</div>
        <div class="vital-value ${level}">${v[key]}<span class="vital-unit"> ${unit}</span></div></div>`;
    };
    const tile = (label, value, bad) =>
      `<div class="info-tile"><div class="info-tile-label">${label}</div><div class="info-tile-value"${bad ? ' style="color:var(--red)"' : ''}>${value}</div></div>`;

    setHTML('detailLive', `
      <div class="detail-header">
        <div>
          <h1 class="detail-patient-name">${local(p.name)}</h1>
          <div class="detail-subtitle">${years(p.age)} · ${local(p.location)} · ${p.device}
            <span class="status-pill ${status}">${t(status)}</span></div>
        </div>
        <button class="btn" data-key="csv" data-export>${t('export')}</button>
      </div>
      <div class="ai-card ${status === 'stable' ? 'ai-card-stable' : status}">
        <div class="ai-icon" aria-hidden="true">📈</div>
        <div><div class="ai-title">${t('analysis')}</div>
          <div class="ai-text">
            <p>${alerts.length ? alerts.map(alertText).join(' · ') : t('analysisOk')}</p>
            <p>${t('forecast', { m: forecast.horizonMinutes, v: `<strong>${forecast.value}</strong>` })}</p>
          </div>
          <div class="ai-method">${t('method')}</div></div>
      </div>
      <h2 class="section-header">${t('current')}</h2>
      <div class="vitals-grid">${vital('💧', 'spo2', '%')}${vital('❤️', 'pulse', t('bpm'))}${vital('🌡️', 'temp', '°C')}${vital('🧠', 'stress', '%')}</div>
      <h2 class="section-header">${t('charts')}</h2>
      <div class="charts">
        ${chart(`${t('temp')}, °C (${t('forecastLine')})`, 'temp', p.history.temp, forecast)}
        ${chart(`${t('pulse')}, ${t('bpm')}`, 'pulse', p.history.pulse)}
        ${chart('SpO₂, %', 'spo2', p.history.spo2)}
      </div>
      <h2 class="section-header">${t('extra')}</h2>
      <div class="additional-info">
        ${tile(t('motion'), p.fall ? t('motionFall') : t('motionOk'), p.fall)}
        ${tile(t('rhythm'), irregular ? t('rhythmBad') : t('rhythmOk'), irregular)}
        ${tile(t('battery'), `${battery}%${battery < 30 ? ` · ${t('charge')}` : ''}`, battery < 30)}
        ${tile(t('location'), local(p.location))}
      </div>`);

    setHTML('scenarios', Object.keys(SCENARIOS).map((s) =>
      `<button class="btn${p.scenario === s ? ' active' : ''}" data-key="s-${s}" data-scenario="${s}" aria-pressed="${p.scenario === s}">${t(s)}</button>`).join(''));

    const events = state.log.filter((e) => e.patientId === p.id).slice(0, 12);
    setHTML('eventLog', events.map((e) => {
      const suffix = e.type === 'resolved' ? ` — ${t('resolved')}` : e.type === 'acked' ? ` — ${t('acknowledged')}` : '';
      return `<li><time>${time(e.at)}</time><span class="${e.type === 'raised' ? e.alert.level : e.type}">${alertText(e.alert)}${suffix}</span></li>`;
    }).join('') || `<li>${t('logEmpty')}</li>`);
  }

  // ---------- family view ----------
  function renderFamily() {
    setHTML('pvSelector', sim.patients.map((p) =>
      `<button class="pv-sel-btn${p.id === state.selected ? ' active' : ''}" data-key="f-${p.id}" data-patient="${p.id}" aria-pressed="${p.id === state.selected}">${local(p.name)}</button>`).join(''));

    const p = sim.find(state.selected);
    const { status, alerts } = core.evaluate(p);
    const vital = (icon, key, unit, label) => {
      const level = core.classify(key, p.vitals[key]);
      return `<div class="pv-vital"><span class="pv-vital-icon" aria-hidden="true">${icon}</span><span class="pv-vital-val ${level}">${p.vitals[key]}${unit}</span><span class="pv-vital-lbl">${label}</span></div>`;
    };
    $('pvCard').className = `pv-card ${status}-bg`;
    setHTML('pvCard', `
      <div class="pv-patient-label">${t('watched')}</div>
      <div class="pv-patient-name">${local(p.name)}, ${years(p.age)}</div>
      <span class="pv-status-icon" aria-hidden="true">${{ critical: '🚨', warning: '⚠️', stable: '✅' }[status]}</span>
      <h1 class="pv-status-text ${LEVEL[status]}">${t('f_' + status)}</h1>
      <p class="pv-status-desc">${t('d_' + status)}</p>
      ${alerts.length ? `<div class="phone-notif visible"><div class="notif-body">${alerts.map((a) => `<p>${alertText(a)}</p>`).join('')}</div></div>` : ''}
      <div class="pv-vitals-row">${vital('❤️', 'pulse', '', t('bpm'))}${vital('💧', 'spo2', '%', 'SpO₂')}${vital('🌡️', 'temp', '°C', t('temp'))}</div>
      ${state.checked ? `<div class="check-result visible" role="status"><p>${t('checked')}</p><p>${t('battery')}: ${Math.round(p.vitals.battery)}%</p><p>${p.device}</p></div>` : ''}
      <button class="pv-btn check" data-key="check" data-check>${t('check')}</button>
      ${status === 'critical' ? `<button class="pv-btn sos" data-key="call" data-call>${t('call')}</button>` : ''}`);
  }

  // ---------- shell ----------
  const isFamily = () => location.hash === '#family';

  function render() {
    const family = isFamily();
    $('doctorView').hidden = family;
    $('patientView').hidden = !family;
    $('btnDoctor').classList.toggle('active', !family);
    $('btnPatient').classList.toggle('active', family);
    $('btnDoctor').setAttribute('aria-pressed', !family);
    $('btnPatient').setAttribute('aria-pressed', family);
    if (family) return renderFamily();
    renderAlerts();
    renderList();
    renderDetail();
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    $('online').textContent = t('online', { n: sim.patients.length });
    $('search').placeholder = t('search');
    $('search').setAttribute('aria-label', t('search'));
    $('notes').placeholder = t('notesHint');
    $('notes').setAttribute('aria-label', t('notes'));
    $('lang').setAttribute('aria-label', t('language'));
    $('lang').value = state.lang;
    renderPause();
  }

  function renderPause() {
    $('pause').textContent = state.paused ? '▶' : '⏸';
    $('pause').setAttribute('aria-label', state.paused ? t('resume') : t('pause'));
    $('pause').title = state.paused ? t('resume') : t('pause');
  }

  function select(id) {
    state.selected = id;
    state.checked = false;
    $('notes').value = store.get('notes:' + id) || '';
    render();
  }

  function exportCSV() {
    const p = sim.find(state.selected);
    const url = URL.createObjectURL(new Blob([core.toCSV(p, STEP_MINUTES)], { type: 'text/csv' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `${p.device}.csv` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if (data.patient) select(Number(data.patient));
    else if (data.ack) {
      state.acked.add(data.ack);
      addLog(state.active.get(data.ack), 'acked');
      render();
    } else if (data.scenario) {
      sim.setScenario(state.selected, data.scenario);
      trackAlerts();
      render();
    } else if ('export' in data) exportCSV();
    else if ('check' in data) { state.checked = true; render(); }
    else if ('call' in data) alert(t('callDemo'));
  });
  $('btnDoctor').addEventListener('click', () => { location.hash = ''; });
  $('btnPatient').addEventListener('click', () => { location.hash = 'family'; });
  $('pause').addEventListener('click', () => { state.paused = !state.paused; renderPause(); });
  $('search').addEventListener('input', (e) => { state.query = e.target.value; renderList(); });
  $('notes').addEventListener('input', (e) => store.set('notes:' + state.selected, e.target.value));
  $('lang').addEventListener('change', (e) => {
    state.lang = e.target.value;
    store.set('lang', state.lang);
    applyLanguage();
    render();
  });
  window.addEventListener('hashchange', render);

  const updateClock = () => { $('clock').textContent = time(new Date()); };
  setInterval(updateClock, 1000);
  setInterval(() => {
    if (state.paused) return;
    sim.tick();
    trackAlerts();
    render();
  }, TICK_MS);

  updateClock();
  applyLanguage();
  trackAlerts();
  select(1);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline mode is optional */ });
  }
})();
