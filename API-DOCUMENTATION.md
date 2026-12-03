# D2 Aerospace REST & WebSocket API Documentation

FastAPI OpenAPI interactive documentation is served automatically at `/docs` and `/openapi.json` when running `/backend/app/main.py`.

## Endpoints

### Components
- `GET /api/components` — List registered dummy aerospace components.
- `POST /api/components` — Register component (rejects duplicate `component_code` or duplicate `ble_sensor_mac` with `409`).
- `GET /api/components/{id}` — Retrieve component details.
- `PUT /api/components/{id}` — Update component details or sensor assignment.
- `GET /api/components/{id}/history` — Retrieve all sessions and append-only inspection records for the component.

### Handling Sessions
- `POST /api/sessions` — Start a new handling session without overwriting prior records.
- `GET /api/sessions` — List sessions.
- `GET /api/sessions/{id}` — Get session detail.
- `POST /api/sessions/{id}/reset` — Operator manual reset workflow (blocked `409` if hardwired E-stop active).

### Sensor & Gateway Events
- `POST /api/events` — Ingest normalized event window through validation, feature extraction, Random Forest prediction, and deterministic policy.
- `GET /api/events`, `GET /api/events/{id}`, `GET /api/events/latest`, `GET /api/gateway/status`.

### AI & Visual Inspection
- `POST /api/ai/analyze`, `GET /api/ai/results`, `GET /api/ai/models`, `GET /api/ai/models/active`, `POST /api/ai/models/train`, `GET /api/ai/models/validation`.
- `POST /api/visual-inspections/upload` — Validates image MIME (`image/jpeg`, `image/png`, `image/webp`) and 5 MB limit.
- `POST /api/visual-inspections/analyze` — Server-side optional Gemini visual observation proxy (never overrides D2 safety decisions).

### Inspection Records & Hardware
- `GET /api/inspection-records`, `GET /api/inspection-records/{id}`, `GET /api/inspection-records/export` (CSV/PDF).
- `GET /api/hardware/status`, `POST /api/hardware/commands` — Server-side enforcement of E-stop, 5s heartbeat rule, duplicate command IDs, single-servo exclusion, and fail-closed release gate interlock.

### Real-Time WebSocket
- `WS /ws/telemetry` — Streams `{ "channel": "<topic>", "payload": ... }` updates for sensor telemetry, AI decisions, controller feedback, hardware health, and alerts.
