const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core.js');

const patient = (over = {}) => ({
  vitals: { pulse: 70, spo2: 97, temp: 36.6, stress: 20, battery: 80, ...over.vitals },
  history: { pulse: [70, 70, 70], spo2: [97, 97, 97], temp: [36.6, 36.6, 36.6], ...over.history },
  rr: Array(30).fill(857),
  fall: over.fall ?? false,
});

test('classify respects threshold boundaries', () => {
  assert.equal(core.classify('spo2', 95), 'ok');
  assert.equal(core.classify('spo2', 94), 'warn');
  assert.equal(core.classify('spo2', 90), 'warn');
  assert.equal(core.classify('spo2', 89), 'crit');
  assert.equal(core.classify('pulse', 100), 'ok');
  assert.equal(core.classify('pulse', 101), 'warn');
  assert.equal(core.classify('pulse', 39), 'crit');
  assert.equal(core.classify('temp', 38.5), 'crit');
});

test('classify rejects bad input instead of reporting it as normal', () => {
  assert.throws(() => core.classify('spo2', NaN), TypeError);
  assert.throws(() => core.classify('spo2', undefined), TypeError);
  assert.throws(() => core.classify('unknown', 1), RangeError);
});

test('forecast is flat for stable temperature', () => {
  assert.deepEqual(core.forecastTemperature(Array(12).fill(36.6)), { value: 36.6, horizonMinutes: 90, feverInMinutes: null });
});

test('forecast predicts fever from a rising trend', () => {
  const f = core.forecastTemperature([36.8, 36.9, 37.0, 37.2, 37.4, 37.5, 37.6, 37.7, 37.8, 37.8, 37.9, 37.8]);
  assert.ok(f.value > 38 && f.value < 38.6, `got ${f.value}`);
  assert.ok(f.feverInMinutes > 0 && f.feverInMinutes <= 90);
});

test('forecast needs three samples and reports existing fever', () => {
  assert.equal(core.forecastTemperature([36.6, 36.7]), null);
  assert.equal(core.forecastTemperature([38.2, 38.2, 38.2]).feverInMinutes, 0);
});

const trace = (after) => Array.from({ length: 200 }, (_, i) => ({ t: i * 100, g: i === 30 ? 3.2 : i > 30 ? after(i) : 1.1 }));

test('fall = impact followed by stillness', () => {
  assert.deepEqual(core.detectFall(trace(() => 1.02)), { fall: true, impactAt: 3000 });
});

test('no fall when the person keeps moving, without impact, or with too little data', () => {
  assert.equal(core.detectFall(trace((i) => (i % 2 ? 1.4 : 0.7))).fall, false);
  assert.equal(core.detectFall(trace(() => 1).map((s) => ({ ...s, g: 1 }))).fall, false);
  assert.equal(core.detectFall(trace(() => 1).slice(0, 80)).fall, false);
  assert.equal(core.detectFall([]).fall, false);
});

test('rhythm analysis separates regular and irregular beats', () => {
  assert.equal(core.analyseRhythm(Array(20).fill(800)).irregular, false);
  assert.equal(core.analyseRhythm(Array.from({ length: 20 }, (_, i) => (i % 2 ? 600 : 1000))).irregular, true);
  assert.equal(core.analyseRhythm([600, 1000]).irregular, false);
});

test('evaluate combines alerts into a status', () => {
  assert.equal(core.evaluate(patient()).status, 'stable');
  assert.equal(core.evaluate(patient({ fall: true })).status, 'critical');
  const warning = core.evaluate(patient({ vitals: { pulse: 112 } }));
  assert.equal(warning.status, 'warning');
  assert.deepEqual(warning.alerts, [{ code: 'pulseHigh', level: 'warning', value: 112 }]);
});

test('low battery raises an alert but does not change the medical status', () => {
  const result = core.evaluate(patient({ vitals: { battery: 12 } }));
  assert.equal(result.status, 'stable');
  assert.deepEqual(result.alerts.map((a) => a.code), ['battery']);
});

test('CSV has a header and one row per sample', () => {
  assert.equal(core.toCSV(patient()), 'minutes,pulse_bpm,spo2_percent,temperature_c\n-20,70,97,36.6\n-10,70,97,36.6\n0,70,97,36.6\n');
});
