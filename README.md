# DermoSense Pro

**Smart medical patch concept for villages without doctors**

[![CI](https://github.com/romiisromie/DermoSense-Pro/actions/workflows/ci.yml/badge.svg)](https://github.com/romiisromie/DermoSense-Pro/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Open the live demo](https://dermo-sense-pro.vercel.app)**

![Doctor dashboard](docs/dashboard.png)

> **This is a demo prototype, not a medical device.** All patients and readings are simulated. The algorithms are simple heuristics that have not been clinically validated. Do not use them for diagnosis or treatment.

## The problem

In Kazakhstan, there are over 350 villages without doctors. One in five rural residents is over 60 years old. Heart attacks, strokes, falls, and low oxygen levels can be fatal when help comes late, and a nurse cannot physically visit every patient every day.

## The idea

A thin patch (1.8 mm) measures vital signs and sends them through the patient's phone to a doctor and to relatives.

`Patch → Bluetooth → patient's phone → internet → cloud → doctor dashboard and family app`

| Sensor | What it measures |
|--------|------------------|
| MAX30100 | Heart rate, SpO₂ |
| MPU6050 | Motion, falls |
| Temperature sensor | Body temperature |
| GSR sensor | Stress, dehydration |
| Sweat sensor | Sweat level |

![3D model of the patch opened into layers](docs/patch.png)

Explore it on the [device page](https://dermo-sense-pro.vercel.app/device.html). Layer order and dimensions are a concept, not a finished design.

Hardware targets: 5–7 days of battery life, wireless charging, IP67 water resistance.

## What works today

| Part | Status |
|------|--------|
| Doctor dashboard: alerts, search, charts, notes, event log, CSV export | Working |
| Device page: interactive 3D model of the patch | Working |
| Family view with plain-language status | Working |
| Alert rules, temperature forecast, fall and rhythm detection | Working on simulated data |
| Russian, Kazakh and English interface, offline mode | Working |
| Physical patch, Bluetooth, cloud, user accounts, real emergency calls | Concept |

### How the analysis works

- **Temperature forecast:** a linear trend over the last two hours, halved and projected 90 minutes ahead.
- **Fall detection:** an impact of at least 2.5 g followed by 10 seconds of stillness.
- **Rhythm check:** high variation between neighbouring heartbeats.
- **Alert limits:** see `THRESHOLDS` in [`src/core.js`](src/core.js).

## Run it

Download the ZIP from [Releases](https://github.com/romiisromie/DermoSense-Pro/releases) or clone the repository, then open `index.html` in a browser. There is nothing to install.

```bash
git clone https://github.com/romiisromie/DermoSense-Pro.git
```

With Docker, open http://localhost:8080 after running:

```bash
docker run --rm -p 8080:8080 ghcr.io/romiisromie/dermosense-pro:1.1.0
```

Try it: choose a patient, then pick **Fall** or **Fever** under **Simulation scenario** and watch the alerts change.

## Development

Plain HTML, CSS and JavaScript with nothing to install; three.js is bundled for the device page. Tests need Node.js 22 or newer:

```bash
npm test
```

```
├── index.html           # Dashboard and family view
├── device.html          # 3D device page
├── src/
│   ├── core.js          # Alert rules, forecast, detectors
│   ├── simulator.js     # Fictional patients and scenarios
│   ├── i18n.js          # Russian, Kazakh, English texts
│   ├── app.js           # Interface
│   ├── patch.js         # Layers and sensor positions
│   ├── device.js        # 3D model and its controls
│   └── *.css
├── vendor/              # Bundled three.js (MIT)
├── tests/               # Automated tests
├── sw.js                # Offline mode
└── Dockerfile
```

To publish a new version, update `package.json` and `CHANGELOG.md`, then push a matching tag such as `v1.1.1`. GitHub Actions creates the release and the container package.

## License

[MIT](LICENSE) © 2026 Ramina Ibraimova
