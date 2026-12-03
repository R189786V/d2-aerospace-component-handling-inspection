# D2 Aerospace Component Handling Inspection

Engineering demonstrator for monitoring sensitive dummy aerospace components inside foam-lined handling enclosures using a BLE three-axis accelerometer (`KKMCN S5 / KSensor`), `GAO 217030` BLE gateway over authenticated MQTT (`port 61613`), AI handling classification (`Random Forest`), deterministic safety policy, and an `Arduino UNO R3` USB serial controller driving two `MG996R` servos with independent `SW1`/`SW2` switch confirmation and a hardwired E-stop.

> **Engineering Demonstrator Disclaimer:** This software is an engineering demonstrator. It does not certify airworthiness or prove that a component is physically undamaged.

## Operating Modes

- **DEMO MODE (Default in Preview):** Runs the built-in D2 simulator, feature extraction (`d2-feat-v1.2.0`), 3-class Random Forest ensemble (`d2-rf-v1.0-demo`), deterministic policy layer, and simulated UNO serial controller inside the browser with persistent IndexedDB storage. Every simulated value is labeled `DEMO / SYNTHETIC`.
- **LIVE MODE:** Connects via the `/api/*` abstraction layer (`VITE_API_BASE_URL`) to the Python FastAPI backend (`/backend`), PostgreSQL, Mosquitto MQTT (`port 61613`), and Windows/Linux USB serial (`COM3` / `/dev/ttyACM0`).

## Architecture: Same Software Pipeline

```
BLE Sensor / Simulator (13 Scenarios)
  → GAO 217030 MQTT / Acquisition Adapter
  → Validation & Component Identity Association
  → Normalized D2 Event (2.0s / 800 samples target, 0.5s pre-trigger)
  → Feature Extraction (Peak, RMS, Jerk, Pulse Duration, Peaks, Orientation)
  → Random Forest Handling Classifier (Uncalibrated Estimate)
  → Deterministic D2 Decision Policy (Rules A–E)
  → Arduino UNO R3 USB Serial Safety Gate (1s HB, 5s Timeout, E-Stop D5)
  → MG996R Servos & SW1 (Tray OPEN) / SW2 (Gate CLOSED) Feedback
  → Persistent Store, Append-Only Inspection Records & Audit Trail
```

## Quick Start (Preview / Local Frontend)

1. Install Node dependencies: `npm install`
2. Run dev server on port 3000: `npm run dev`
3. Run automated TypeScript pipeline & safety tests: `npm test`
4. Build production bundle: `npm run build`

## Run with Docker on Windows

You can run the full stack (`frontend`, `backend`, `postgres`, and authenticated `mosquitto` on port `61613`) with Docker Desktop on Windows. When no physical BLE sensor, GAO gateway, or Arduino UNO R3 is connected, the application runs cleanly in **DEMO MODE**.

1. Copy `.env.example` to `.env` (and replace the placeholder passwords/keys as needed):
   ```powershell
   copy .env.example .env
   ```
   *(In PowerShell, you can also run `Copy-Item .env.example .env`.)*
2. Build and start all services:
   ```powershell
   docker compose up --build
   ```
3. Open `http://localhost:3000` in your browser.
   - Frontend is served on `http://localhost:3000` (proxies `/api/*` to the backend container while keeping `/api/visual-inspections/analyze` server-side).
   - FastAPI backend OpenAPI docs are available on `http://localhost:8000/docs`.
   - Mosquitto MQTT listens on port `61613` with anonymous access disabled.
   - For physical Windows `COMx` USB serial connections in **LIVE MODE**, see [WINDOWS-DEPLOYMENT.md](./WINDOWS-DEPLOYMENT.md).

## Full Hardware Backend Setup

See [WINDOWS-DEPLOYMENT.md](./WINDOWS-DEPLOYMENT.md), [API-DOCUMENTATION.md](./API-DOCUMENTATION.md), and [PROJECT-SPECIFICATION.md](./PROJECT-SPECIFICATION.md).
