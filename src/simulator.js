/*
 * Simulated patches. All people, addresses and readings are fictional.
 * One tick stands for 10 minutes of monitoring.
 */
(function (root, factory) {
  const core = typeof require === 'function' ? require('./core.js') : root.DermoCore;
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DermoSimulator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';

  const STEP_MINUTES = 10;
  const MAX_POINTS = 48;

  // Each scenario overrides the patient's own baseline.
  const SCENARIOS = Object.freeze({
    normal: {},
    fall: { spo2: 87, temp: 38.2, stress: 78 },
    fever: { temp: 39, pulse: 98, stress: 48 },
    hypoxia: { spo2: 86, pulse: 96, stress: 62 },
    tachycardia: { pulse: 114, spo2: 93, stress: 56 },
    arrhythmia: { pulse: 92, stress: 45 },
  });

  const SEED = [
    {
      id: 1, name: { ru: 'Айша К.', en: 'Aisha K.' }, age: 72, device: 'DS-PRO-0421', scenario: 'fall', battery: 23,
      location: { ru: 'с. Карасу, ул. Жасыл 14', en: 'Karasu village, Zhasyl St 14' },
      baseline: { pulse: 80, spo2: 96, temp: 36.7, stress: 25 },
      history: {
        pulse: [78, 80, 79, 83, 85, 82, 84, 81, 82, 84, 83, 82],
        spo2: [95, 94, 93, 92, 90, 89, 88, 88, 87, 87, 88, 87],
        temp: [36.8, 36.9, 37.0, 37.2, 37.4, 37.5, 37.6, 37.7, 37.8, 37.8, 37.9, 37.8],
      },
    },
    {
      id: 2, name: { ru: 'Ербол С.', en: 'Yerbol S.' }, age: 68, device: 'DS-PRO-0388', scenario: 'normal', battery: 81,
      location: { ru: 'с. Акжол, ул. Береке 7', en: 'Akzhol village, Bereke St 7' },
      baseline: { pulse: 71, spo2: 97, temp: 36.6, stress: 22 },
      history: {
        pulse: [70, 72, 71, 73, 70, 71, 72, 71, 70, 72, 71, 71],
        spo2: [96, 97, 96, 96, 97, 96, 96, 97, 96, 96, 97, 96],
        temp: [36.5, 36.6, 36.6, 36.5, 36.7, 36.6, 36.6, 36.5, 36.6, 36.6, 36.7, 36.6],
      },
    },
    {
      id: 3, name: { ru: 'Раушан М.', en: 'Raushan M.' }, age: 80, device: 'DS-PRO-0401', scenario: 'tachycardia', battery: 47,
      location: { ru: 'с. Сарыбел, ул. Достык 3', en: 'Sarybel village, Dostyk St 3' },
      baseline: { pulse: 78, spo2: 96, temp: 36.8, stress: 28 },
      history: {
        pulse: [85, 88, 92, 96, 100, 105, 108, 110, 112, 113, 112, 112],
        spo2: [96, 95, 95, 94, 94, 93, 93, 93, 92, 93, 93, 93],
        temp: [36.8, 36.9, 36.8, 36.9, 36.8, 36.9, 36.9, 36.8, 36.9, 36.8, 36.9, 36.8],
      },
    },
    {
      id: 4, name: { ru: 'Ораз Т.', en: 'Oraz T.' }, age: 65, device: 'DS-PRO-0399', scenario: 'normal', battery: 92,
      location: { ru: 'с. Тасбогет, ул. Мир 22', en: 'Tasboget village, Mir St 22' },
      baseline: { pulse: 68, spo2: 98, temp: 36.4, stress: 18 },
      history: {
        pulse: [67, 68, 69, 67, 68, 68, 67, 69, 68, 68, 67, 68],
        spo2: [98, 98, 99, 98, 98, 99, 98, 98, 99, 98, 98, 98],
        temp: [36.3, 36.4, 36.4, 36.3, 36.5, 36.4, 36.4, 36.3, 36.4, 36.5, 36.4, 36.4],
      },
    },
  ];

  /** Small seedable generator (mulberry32) so tests are repeatable. */
  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 20 s accelerometer trace; a fall adds a spike and then stillness. */
  function accelerationTrace(rng, fall) {
    return Array.from({ length: 201 }, (_, i) => {
      const t = i * 100;
      if (fall && t === 3000) return { t, g: 3.4 };
      const swing = fall && t > 3000 ? 0.04 : 0.5;
      return { t, g: 1 + (rng() - 0.5) * swing };
    });
  }

  function createSimulator({ seed = Date.now() } = {}) {
    const rng = createRng(seed);
    const noise = (size) => (rng() - 0.5) * 2 * size;
    const patients = JSON.parse(JSON.stringify(SEED)).map(({ battery, ...p }) => ({
      ...p,
      vitals: {
        pulse: p.history.pulse.at(-1),
        spo2: p.history.spo2.at(-1),
        temp: p.history.temp.at(-1),
        stress: SCENARIOS[p.scenario].stress ?? p.baseline.stress,
        battery,
      },
      fall: false,
      rr: [],
    }));

    const find = (id) => {
      const patient = patients.find((p) => p.id === id);
      if (!patient) throw new RangeError(`Unknown patient: ${id}`);
      return patient;
    };

    // Sensor signals are simulated; the flags come from the real detectors.
    function readSensors(p) {
      const spread = p.scenario === 'arrhythmia' ? 0.3 : 0.03;
      p.rr = Array.from({ length: 30 }, () => (60000 / p.vitals.pulse) * (1 + noise(spread)));
      p.fall = core.detectFall(accelerationTrace(rng, p.scenario === 'fall')).fall;
    }

    function tick() {
      for (const p of patients) {
        const target = { ...p.baseline, ...SCENARIOS[p.scenario] };
        const move = (key, jitter, digits) => {
          const next = p.vitals[key] + (target[key] - p.vitals[key]) * 0.25 + noise(jitter);
          p.vitals[key] = Number(next.toFixed(digits));
        };
        move('pulse', 1.5, 0);
        move('spo2', 0.6, 0);
        move('temp', 0.06, 1);
        move('stress', 2, 0);
        p.vitals.spo2 = Math.min(100, p.vitals.spo2);
        p.vitals.battery = Math.max(1, p.vitals.battery - 0.12); // about 6 days per charge
        for (const key of ['pulse', 'spo2', 'temp']) {
          p.history[key].push(p.vitals[key]);
          if (p.history[key].length > MAX_POINTS) p.history[key].shift();
        }
        readSensors(p);
      }
    }

    function setScenario(id, scenario) {
      if (!Object.hasOwn(SCENARIOS, scenario)) throw new RangeError(`Unknown scenario: ${scenario}`);
      const patient = find(id);
      patient.scenario = scenario;
      readSensors(patient);
    }

    patients.forEach(readSensors);
    return { patients, find, tick, setScenario };
  }

  return { createSimulator, createRng, SCENARIOS, STEP_MINUTES };
});
