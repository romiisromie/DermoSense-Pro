/*
 * DermoSense core: pure monitoring logic, no DOM.
 * Works as a classic browser script (window.DermoCore) and as a Node module.
 * Demo heuristics only. Not clinically validated.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DermoCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // A value is `warn`/`crit` when it is below `low` or above `high`.
  const THRESHOLDS = Object.freeze({
    spo2: { warn: { low: 95 }, crit: { low: 90 } },
    pulse: { warn: { low: 50, high: 100 }, crit: { low: 40, high: 130 } },
    temp: { warn: { low: 35.5, high: 37.4 }, crit: { low: 35, high: 38.4 } },
    stress: { warn: { high: 50 } },
    battery: { warn: { low: 30 } },
  });

  const FEVER_C = 38;
  const FORECAST_MINUTES = 90;
  // Body temperature does not keep rising linearly, so the trend is halved.
  const TREND_DAMPING = 0.5;

  const outside = (value, limits) =>
    Boolean(limits) && (value < (limits.low ?? -Infinity) || value > (limits.high ?? Infinity));

  function classify(metric, value) {
    const limits = THRESHOLDS[metric];
    if (!limits) throw new RangeError(`Unknown metric: ${metric}`);
    if (!Number.isFinite(value)) throw new TypeError(`${metric} must be a finite number`);
    if (outside(value, limits.crit)) return 'crit';
    if (outside(value, limits.warn)) return 'warn';
    return 'ok';
  }

  /** Least-squares slope of evenly spaced samples, in units per sample. */
  function slope(samples) {
    const n = samples.length;
    if (n < 2) return 0;
    const midX = (n - 1) / 2;
    const midY = samples.reduce((a, b) => a + b, 0) / n;
    let top = 0;
    let bottom = 0;
    samples.forEach((y, x) => {
      top += (x - midX) * (y - midY);
      bottom += (x - midX) ** 2;
    });
    return top / bottom;
  }

  /** Extrapolates temperature from the damped trend of the last 12 samples. */
  function forecastTemperature(samples, { stepMinutes = 10, horizonMinutes = FORECAST_MINUTES } = {}) {
    if (samples.length < 3) return null;
    const recent = samples.slice(-12);
    const current = recent[recent.length - 1];
    const perMinute = (slope(recent) / stepMinutes) * TREND_DAMPING;
    const value = Math.min(41.5, Math.max(34, current + perMinute * horizonMinutes));
    let feverInMinutes = null;
    if (current >= FEVER_C) feverInMinutes = 0;
    else if (perMinute > 0) {
      const minutes = Math.ceil((FEVER_C - current) / perMinute);
      if (minutes <= horizonMinutes) feverInMinutes = minutes;
    }
    return { value: Math.round(value * 10) / 10, horizonMinutes, feverInMinutes };
  }

  /**
   * Fall = impact spike followed by stillness.
   * samples: [{ t: milliseconds, g: acceleration magnitude }], sorted by time.
   */
  function detectFall(samples, { impactG = 2.5, settleMs = 2000, stillMs = 10000, tolerance = 0.15 } = {}) {
    for (const impact of samples) {
      if (impact.g < impactG) continue;
      const from = impact.t + settleMs;
      const until = from + stillMs;
      if (samples[samples.length - 1].t < until) break; // not enough data yet
      const rest = samples.filter((s) => s.t >= from && s.t <= until);
      if (rest.length > 1 && rest.every((s) => Math.abs(s.g - 1) <= tolerance)) {
        return { fall: true, impactAt: impact.t };
      }
    }
    return { fall: false, impactAt: null };
  }

  /** Flags irregular rhythm when beat-to-beat variation (RMSSD / mean RR) is high. */
  function analyseRhythm(rr, { minBeats = 10, limit = 0.15 } = {}) {
    if (rr.length < minBeats) return { irregular: false, variation: null };
    const mean = rr.reduce((a, b) => a + b, 0) / rr.length;
    let sum = 0;
    for (let i = 1; i < rr.length; i++) sum += (rr[i] - rr[i - 1]) ** 2;
    const variation = Math.sqrt(sum / (rr.length - 1)) / mean;
    return { irregular: variation > limit, variation };
  }

  /** Combines every check into a status, a list of alerts and a forecast. */
  function evaluate(patient) {
    const { vitals, history } = patient;
    const alerts = [];
    const add = (code, level, value) => alerts.push({ code, level, value });

    if (patient.fall) add('fall', 'critical');
    for (const metric of ['spo2', 'pulse', 'temp']) {
      const result = classify(metric, vitals[metric]);
      if (result === 'ok') continue;
      const low = vitals[metric] < (THRESHOLDS[metric].warn.low ?? -Infinity);
      add(metric + (low ? 'Low' : 'High'), result === 'crit' ? 'critical' : 'warning', vitals[metric]);
    }
    if (analyseRhythm(patient.rr || []).irregular) add('rhythm', 'warning');

    const forecast = forecastTemperature(history.temp);
    if (forecast && forecast.feverInMinutes > 0) add('feverSoon', 'warning', forecast.feverInMinutes);

    // A low battery is a device problem and must not change the medical status.
    const status = alerts.some((a) => a.level === 'critical') ? 'critical' : alerts.length ? 'warning' : 'stable';
    if (classify('battery', vitals.battery) !== 'ok') add('battery', 'warning', Math.round(vitals.battery));
    return { status, alerts, forecast };
  }

  function toCSV(patient, stepMinutes = 10) {
    const { pulse, spo2, temp } = patient.history;
    const rows = pulse.map((p, i) => [(i - pulse.length + 1) * stepMinutes, p, spo2[i], temp[i]].join(','));
    return ['minutes,pulse_bpm,spo2_percent,temperature_c', ...rows].join('\n') + '\n';
  }

  return { THRESHOLDS, FEVER_C, FORECAST_MINUTES, classify, slope, forecastTemperature, detectFall, analyseRhythm, evaluate, toCSV };
});
