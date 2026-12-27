const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SIZE, LAYERS, WINDOWS } = require('../src/patch.js');
const texts = require('../src/i18n.js');
const root = path.join(__dirname, '..');

test('layers add up to the stated thickness', () => {
  const sum = LAYERS.reduce((a, l) => a + l.thickness, 0);
  assert.ok(Math.abs(sum - SIZE.thickness) < 1e-9);
});

test('sensor windows fit inside the patch and do not overlap', () => {
  const cx = SIZE.width / 2 - SIZE.radius;
  const cz = SIZE.depth / 2 - SIZE.radius;
  WINDOWS.forEach((w, i) => {
    const toCorner = Math.hypot(Math.max(0, Math.abs(w.x) - cx), Math.max(0, Math.abs(w.z) - cz));
    assert.ok(toCorner + w.r < SIZE.radius - 1.5, `${w.part} is too close to the edge`);
    for (const o of WINDOWS.slice(i + 1)) assert.ok(Math.hypot(w.x - o.x, w.z - o.z) > w.r + o.r, `${w.part}/${o.part}`);
  });
});

test('every layer and part has a name and a description', () => {
  for (const id of LAYERS.flatMap((l) => [l.id, ...l.parts])) {
    for (const lang of Object.keys(texts)) assert.ok(texts[lang]['p_' + id] && texts[lang]['pd_' + id], `${lang}.${id}`);
  }
});

test('every file cached for offline use exists', () => {
  const list = fs.readFileSync(path.join(root, 'sw.js'), 'utf8').match(/FILES = \[([^\]]+)\]/)[1];
  for (const [, file] of list.matchAll(/'([^']+)'/g)) assert.ok(fs.existsSync(path.join(root, file)), file);
});
