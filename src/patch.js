/*
 * Concept geometry of the patch. Units: millimetres, x/z across the skin.
 * Works in the browser (window.DermoPatch) and in Node tests.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DermoPatch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return {
    SIZE: { width: 60, depth: 38, radius: 14, thickness: 1.8 },
    // Top to bottom.
    LAYERS: [
      { id: 'cover', thickness: 0.4, parts: [] },
      { id: 'power', thickness: 0.5, parts: ['battery', 'coil'] },
      { id: 'board', thickness: 0.3, parts: ['ble', 'mpu'] },
      { id: 'sensors', thickness: 0.4, parts: ['max', 'thermo', 'gsr', 'sweat'] },
      { id: 'adhesive', thickness: 0.2, parts: [] },
    ],
    // Sensor openings in the adhesive layer: circles of radius r at (x, z).
    WINDOWS: [
      { part: 'max', x: -17, z: 0, r: 6 },
      { part: 'thermo', x: -3, z: -9, r: 3.6 },
      { part: 'gsr', x: -3, z: 7, r: 3.6 },
      { part: 'gsr', x: 7, z: 7, r: 3.6 },
      { part: 'sweat', x: 18, z: -3, r: 6 },
    ],
  };
});
