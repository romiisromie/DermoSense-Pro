/* 3D page: builds the patch from code, handles explode, rotation and selection. */
(function () {
  'use strict';
  const { SIZE, LAYERS, WINDOWS } = window.DermoPatch;
  const texts = window.DermoI18n;
  const $ = (id) => document.getElementById(id);
  const store = {
    get() { try { return localStorage.getItem('dermosense:lang'); } catch { return null; } },
    set(value) { try { localStorage.setItem('dermosense:lang', value); } catch { /* not persisted */ } },
  };
  let lang = texts[store.get()] ? store.get() : 'ru';
  let selected = null;
  let model = null;
  const t = (key) => texts[lang][key];

  // ---------- text side: works even without WebGL ----------
  function renderList() {
    const button = (id, className, label) =>
      `<button class="${className}${selected === id ? ' active' : ''}" data-item="${id}" aria-pressed="${selected === id}">${label}</button>`;
    const focused = document.activeElement?.dataset?.item;
    $('layers').innerHTML = LAYERS.map((layer, i) => `<li>
      ${button(layer.id, 'layer-btn', `<span class="layer-num">${i + 1}</span>${t('p_' + layer.id)}`)}
      ${layer.parts.length ? `<div class="parts">${layer.parts.map((p) => button(p, 'part-btn', t('p_' + p))).join('')}</div>` : ''}
    </li>`).join('');
    if (focused) $('layers').querySelector(`[data-item="${focused}"]`)?.focus({ preventScroll: true });
    $('infoTitle').textContent = selected ? t('p_' + selected) : t('v_hintTitle');
    $('infoText').textContent = selected ? t('pd_' + selected) : t('v_hint');
  }

  function applyLanguage() {
    document.documentElement.lang = lang;
    document.title = `${t('v_title')} — DermoSense Pro`;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nLabel)); });
    $('lang').value = lang;
    renderList();
    updateToggle();
  }

  function updateToggle() {
    $('toggle').textContent = Number($('explode').value) > 50 ? t('v_assemble') : t('v_explode');
  }

  function select(id) {
    selected = selected === id ? null : id;
    renderList();
    if (!model) return;
    model.highlight(selected);
    if (selected && Number($('explode').value) < 60) model.explodeTo(1);
  }

  // ---------- 3D side ----------
  function createModel(canvas) {
    const T = window.THREE;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(32, 1, 1, 600);
    scene.add(new T.HemisphereLight(0xe8f4ff, 0x35506e, 1.3));
    const light = (color, power, x, y, z) => {
      const l = new T.DirectionalLight(color, power);
      l.position.set(x, y, z);
      scene.add(l);
    };
    light(0xffffff, 1.5, 40, 70, 60);
    light(0x00e5ff, 0.7, -70, 20, -50);
    light(0xffffff, 1.3, 10, -80, 30); // the skin side must stay readable

    const patch = new T.Group();
    scene.add(patch);
    const items = {}; // id -> meshes, for highlighting
    const groups = {};

    const material = (color, roughness = 0.6, metalness = 0.1) => new T.MeshStandardMaterial({ color, roughness, metalness });

    function mesh(id, geometry, mat, x, y, z) {
      const m = new T.Mesh(geometry, mat.clone());
      m.position.set(x, y, z);
      m.userData = { id, base: m.material.emissive.getHex(), power: m.material.emissiveIntensity };
      (items[id] ||= []).push(m);
      return m;
    }

    function sheet(height, inset, holes, bevel = 0) {
      const w = SIZE.width / 2 - inset;
      const d = SIZE.depth / 2 - inset;
      const r = SIZE.radius - inset;
      const s = new T.Shape();
      s.moveTo(-w + r, -d);
      s.lineTo(w - r, -d); s.absarc(w - r, -d + r, r, -Math.PI / 2, 0);
      s.lineTo(w, d - r); s.absarc(w - r, d - r, r, 0, Math.PI / 2);
      s.lineTo(-w + r, d); s.absarc(-w + r, d - r, r, Math.PI / 2, Math.PI);
      s.lineTo(-w, -d + r); s.absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5);
      for (const h of holes) {
        const p = new T.Path();
        p.absarc(h.x, -h.z, h.r, 0, Math.PI * 2, true);
        s.holes.push(p);
      }
      const g = new T.ExtrudeGeometry(s, {
        depth: height - bevel * 2, curveSegments: 32,
        bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4,
      });
      g.translate(0, 0, bevel);
      g.rotateX(-Math.PI / 2);
      return g;
    }
    const disc = (r, h) => new T.CylinderGeometry(r, r, h, 48);
    const box = (w, h, d) => new T.BoxGeometry(w, h, d);

    const mats = {
      cover: material(0xdfeaf2, 0.45),
      film: material(0x17324d, 0.7),
      board: material(0x0b5a4a, 0.55),
      sensorFilm: material(0x8a5a1c, 0.6),
      adhesive: material(0xe3b999, 0.85),
      silver: material(0xb8c4cf, 0.35, 0.5),
      copper: material(0xe08a4a, 0.35, 0.5),
      gold: material(0xffc857, 0.35, 0.5),
      chip: material(0x11151c, 0.4),
      white: material(0xf4f8fb, 0.5),
      blue: material(0x3aa0ff, 0.5),
      red: new T.MeshStandardMaterial({ color: 0xff3366, emissive: 0xff1144, emissiveIntensity: 0.9 }),
      green: new T.MeshStandardMaterial({ color: 0x00e676, emissive: 0x00b050, emissiveIntensity: 0.6 }),
    };

    // Each builder receives (add, h): h is the layer height, y = 0 is its bottom.
    const build = {
      cover(add, h) {
        add('cover', sheet(h, 0, [], 0.18), mats.cover, 0, 0, 0);
        add('cover', disc(1.1, 0.06), mats.green, 21, h, 0);
      },
      power(add, h) {
        add('power', sheet(h * 0.3, 1.5, []), mats.film, 0, 0, 0);
        add('battery', box(20, h * 0.65, 22), mats.silver, -12, h * 0.65, 0);
        add('battery', box(1.6, h * 0.66, 22), mats.gold, -2.4, h * 0.65, 0);
        for (let i = 0; i < 6; i++) {
          const ring = new T.TorusGeometry(4 + i * 1.1, 0.32, 8, 64);
          ring.rotateX(Math.PI / 2);
          ring.scale(1, 0.4, 1);
          add('coil', ring, mats.copper, 14, h * 0.45, 0);
        }
      },
      board(add, h) {
        add('board', sheet(h * 0.4, 1.5, []), mats.board, 0, 0, 0);
        const top = h * 0.7;
        const track = (w, d, x, z) => add('board', box(w, 0.05, d), mats.gold, x, h * 0.42, z);
        track(24, 0.35, 0, -3); track(24, 0.35, 0, 0); track(24, 0.35, 0, 3);
        track(0.35, 9, -18, 9); track(0.35, 9, 16, 9); track(34, 0.35, -1, 13);
        add('ble', box(9, h * 0.6, 9), mats.chip, -16, top, 0);
        for (let i = 0; i < 4; i++) add('ble', box(0.6, 0.08, 7), mats.gold, -26 + i * 1.3, h * 0.45, 0); // antenna
        add('mpu', box(6, h * 0.6, 6), mats.chip, 14, top, 0);
        add('mpu', disc(0.5, 0.06), mats.white, 12, h + 0.01, -2);
        for (const [x, z] of [[-4, -8], [1, -8], [6, -8], [-4, 8], [2, 8]]) add('board', box(2, h * 0.4, 1.2), mats.white, x, h * 0.6, z);
      },
      sensors(add, h) {
        add('sensors', sheet(h * 0.4, 1.5, WINDOWS.map((w) => ({ ...w, r: w.r - 0.3 }))), mats.sensorFilm, 0, h * 0.3, 0);
        const mid = h / 2;
        const [max, thermo, gsr1, gsr2, sweat] = WINDOWS;
        add('max', disc(max.r - 0.4, h * 0.8), mats.chip, max.x, mid, max.z);
        for (const [dx, mat] of [[-2.6, mats.red], [0, mats.green], [2.6, mats.white]]) add('max', box(1.7, h, 3), mat, max.x + dx, mid, max.z);
        add('thermo', disc(thermo.r - 0.4, h), mats.silver, thermo.x, mid, thermo.z);
        add('thermo', disc(1.3, h * 1.1), mats.red, thermo.x, mid, thermo.z);
        for (const g of [gsr1, gsr2]) add('gsr', disc(g.r - 0.4, h), mats.gold, g.x, mid, g.z);
        add('sweat', disc(sweat.r - 0.4, h * 0.8), mats.white, sweat.x, mid, sweat.z);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          add('sweat', disc(1, h), mats.blue, sweat.x + Math.cos(a) * 3.4, mid, sweat.z + Math.sin(a) * 3.4);
        }
        add('sweat', disc(1.3, h), mats.blue, sweat.x, mid, sweat.z);
      },
      adhesive(add, h) { add('adhesive', sheet(h, 0, WINDOWS), mats.adhesive, 0, 0, 0); },
    };

    let y = SIZE.thickness;
    LAYERS.forEach((layer, i) => {
      y -= layer.thickness;
      const group = new T.Group();
      group.userData = { rest: y - SIZE.thickness / 2, lift: (LAYERS.length - 1) / 2 - i, thickness: layer.thickness };
      build[layer.id]((...args) => group.add(mesh(...args)), layer.thickness);
      groups[layer.id] = group;
      patch.add(group);
    });

    const markers = LAYERS.map((layer, i) => {
      const el = document.createElement('span');
      el.className = 'marker';
      el.textContent = i + 1;
      $('markers').append(el);
      return { el, group: groups[layer.id] };
    });

    const GAP = 14;
    let explode = 0;
    let animation = null;
    let queued = false;
    const controls = new T.OrbitControls(camera, canvas);
    controls.enableZoom = false;
    controls.enablePan = false;
    canvas.style.touchAction = 'pan-y'; // vertical swipes still scroll the page
    controls.addEventListener('change', requestRender);

    function requestRender() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(render);
    }

    function render() {
      queued = false;
      renderer.render(scene, camera);
      const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      right.y = 0;
      right.normalize();
      // Distance from the centre to the outline in this direction, plus a margin.
      const reach = Math.hypot(right.x * SIZE.width / 2, right.z * SIZE.depth / 2) + 4;
      for (const { el, group } of markers) {
        const p = right.clone().multiplyScalar(-reach).setY(group.position.y).project(camera);
        el.style.transform = `translate(${((p.x + 1) / 2) * canvas.clientWidth - 11}px, ${((1 - p.y) / 2) * canvas.clientHeight - 11}px)`;
      }
      $('markers').style.opacity = explode > 0.5 ? 1 : 0;
    }

    function setExplode(value) {
      explode = value;
      for (const g of Object.values(groups)) g.position.y = g.userData.rest + g.userData.lift * GAP * value;
      requestRender();
    }

    function stop() {
      cancelAnimationFrame(animation);
      animation = null;
    }

    function animate(ms, step, done) {
      stop();
      if (reduced.matches) { step(1); done?.(); return; }
      const start = performance.now();
      const frame = (now) => {
        const k = Math.min(1, Math.max(0, (now - start) / ms));
        step(k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
        if (k < 1) animation = requestAnimationFrame(frame);
        else { animation = null; done?.(); }
      };
      animation = requestAnimationFrame(frame);
    }

    function explodeTo(target) {
      const from = explode;
      animate(900, (k) => {
        setExplode(from + (target - from) * k);
        $('explode').value = Math.round(explode * 100);
        updateToggle();
      });
    }

    // Spherical camera position: azimuth and polar angle around the centre.
    let distance = 150;
    function place(azimuth, polar) {
      camera.position.setFromSphericalCoords(distance, polar, azimuth);
      controls.update();
      requestRender();
    }
    function turnTo(azimuth, polar) {
      const a = controls.getAzimuthalAngle();
      const p = controls.getPolarAngle();
      const da = Math.atan2(Math.sin(azimuth - a), Math.cos(azimuth - a)); // shortest way round
      animate(700, (k) => place(a + da * k, p + (polar - p) * k));
    }

    function resize() {
      const { clientWidth: w, clientHeight: h } = canvas.parentElement;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // Fit the 60 mm width and the opened stack, whichever needs more room.
      const tan = Math.tan((camera.fov * Math.PI) / 360);
      distance = Math.max(42 / tan, 40 / (tan * camera.aspect)) + 15;
      const a = controls.getAzimuthalAngle();
      const p = controls.getPolarAngle();
      place(Number.isFinite(a) ? a : 0, Number.isFinite(p) ? p : 1);
    }

    // A click selects; a drag only rotates.
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { stop(); down = [e.clientX, e.clientY]; });
    canvas.addEventListener('click', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      const box2 = canvas.getBoundingClientRect();
      const pointer = new T.Vector2(((e.clientX - box2.left) / box2.width) * 2 - 1, 1 - ((e.clientY - box2.top) / box2.height) * 2);
      const ray = new T.Raycaster();
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObject(patch, true)[0];
      if (hit) select(hit.object.userData.id);
      else if (selected) select(selected);
    });

    function highlight(id) {
      const layer = LAYERS.find((l) => l.id === id);
      const lit = new Set(layer ? [id, ...layer.parts] : [id]);
      for (const [key, meshes] of Object.entries(items)) {
        for (const m of meshes) {
          const on = id && lit.has(key);
          m.material.emissive.setHex(on ? 0x00a8c0 : m.userData.base);
          m.material.emissiveIntensity = on ? 0.55 : m.userData.power;
          m.material.transparent = Boolean(id) && !on;
          m.material.opacity = id && !on ? 0.28 : 1;
          m.material.needsUpdate = true;
        }
      }
      markers.forEach(({ el }, i) => el.classList.toggle('active', LAYERS[i].id === id || LAYERS[i].parts.includes(id)));
      requestRender();
    }

    new ResizeObserver(resize).observe(canvas.parentElement);
    camera.position.setFromSphericalCoords(distance, 0.98, 0.45);
    controls.update();
    setExplode(0);
    resize();
    return {
      highlight, setExplode, explodeTo, stop,
      rotate: (delta) => turnTo(controls.getAzimuthalAngle() + delta, controls.getPolarAngle()),
      top: () => turnTo(0.45, 0.98),
      skin: () => turnTo(0.45, 2.15),
    };
  }

  // ---------- controls ----------
  $('layers').addEventListener('click', (e) => {
    const button = e.target.closest('[data-item]');
    if (button) select(button.dataset.item);
  });
  $('lang').addEventListener('change', (e) => { lang = e.target.value; store.set(lang); applyLanguage(); });
  $('explode').addEventListener('input', (e) => { model?.stop(); model?.setExplode(e.target.value / 100); updateToggle(); });
  $('toggle').addEventListener('click', () => model?.explodeTo(Number($('explode').value) > 50 ? 0 : 1));
  $('left').addEventListener('click', () => model?.rotate(-Math.PI / 4));
  $('right').addEventListener('click', () => model?.rotate(Math.PI / 4));
  $('top').addEventListener('click', () => model?.top());
  $('skin').addEventListener('click', () => model?.skin());

  applyLanguage();
  try {
    model = createModel($('scene'));
    model.explodeTo(1);
  } catch (error) {
    console.warn('3D view is unavailable:', error);
    $('stage').hidden = true;
    $('controls').hidden = true;
    $('fallback').hidden = false;
  }
})();
