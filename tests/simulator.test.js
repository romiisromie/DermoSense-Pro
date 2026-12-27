const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/core.js');
const texts = require('../src/i18n.js');
const { createSimulator, SCENARIOS } = require('../src/simulator.js');

const codes = (p) => core.evaluate(p).alerts.map((a) => a.code);
const run = (scenario, ticks = 20) => {
  const sim = createSimulator({ seed: 7 });
  sim.setScenario(2, scenario);
  for (let i = 0; i < ticks; i++) sim.tick();
  return sim.find(2);
};

test('initial demo state', () => {
  const sim = createSimulator({ seed: 1 });
  assert.deepEqual(sim.patients.map((p) => core.evaluate(p).status), ['critical', 'stable', 'warning', 'stable']);
});

test('same seed gives the same data', () => {
  const [a, b] = [createSimulator({ seed: 5 }), createSimulator({ seed: 5 })];
  a.tick(); b.tick();
  assert.deepEqual(a.patients, b.patients);
});

test('each scenario triggers its own alert', () => {
  assert.ok(codes(run('fall')).includes('fall'));
  assert.ok(codes(run('fever')).includes('tempHigh'));
  assert.ok(codes(run('hypoxia')).includes('spo2Low'));
  assert.ok(codes(run('tachycardia')).includes('pulseHigh'));
  assert.ok(codes(run('arrhythmia')).includes('rhythm'));
});

test('healthy patients stay stable and recovery clears alerts', () => {
  for (let seed = 0; seed < 20; seed++) {
    const sim = createSimulator({ seed });
    sim.patients.forEach((p) => sim.setScenario(p.id, 'normal'));
    for (let i = 0; i < 40; i++) sim.tick();
    for (let i = 0; i < 20; i++) {
      sim.tick();
      sim.patients.forEach((p) => assert.equal(core.evaluate(p).status, 'stable', `seed ${seed}, patient ${p.id}`));
    }
  }
});

test('long runs stay bounded', () => {
  const p = run('normal', 2000);
  assert.equal(p.history.pulse.length, 48);
  assert.ok(p.vitals.battery >= 1 && p.vitals.spo2 <= 100);
});

test('invalid scenario and patient are rejected', () => {
  const sim = createSimulator({ seed: 1 });
  assert.throws(() => sim.setScenario(1, 'toString'), RangeError);
  assert.throws(() => sim.setScenario(99, 'fall'), RangeError);
});

test('all languages have the same non-empty keys', () => {
  const keys = Object.keys(texts.ru).sort();
  for (const [lang, dict] of Object.entries(texts)) {
    assert.deepEqual(Object.keys(dict).sort(), keys, lang);
    for (const key of keys) {
      const vars = (s) => (s.match(/\{\w+\}/g) || []).sort();
      assert.deepEqual(vars(dict[key]), vars(texts.ru[key]), `${lang}.${key}`);
    }
  }
  for (const s of Object.keys(SCENARIOS)) assert.ok(texts.ru[s], s);
});
