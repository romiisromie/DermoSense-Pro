# Changelog

## 1.1.0 - 2026-12-28

### Added
- Device page: an interactive 3D concept of the patch that opens into five layers.
- Descriptions of every layer and sensor in Russian, Kazakh and English.
- A static picture and the same parts list for browsers without WebGL.

## 1.0.0 - 2026-12-27

First release: the static mockup is now a working prototype.

### Added
- Live simulation of four fictional patients with six scenarios: normal, fall, fever, hypoxia, tachycardia, arrhythmia.
- Alerts calculated from readings, with acknowledgement and an event log.
- 90-minute temperature forecast based on the recent trend.
- Fall detection (impact followed by stillness) and irregular rhythm detection.
- Trend charts, patient search, doctor notes and CSV export.
- Russian, Kazakh and English interface.
- Offline mode, keyboard support and reduced-motion support.
- Automated tests, CI, Docker image and release workflow.

### Changed
- Split the single HTML file into separate style, logic, simulation, translation and interface files.
- Normal body temperature up to 37.4 °C no longer raises a warning; 38.5 °C and above is critical.
- The README now describes what is implemented and what is still a concept.
