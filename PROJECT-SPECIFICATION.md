# D2 Aerospace Component Handling Inspection — Project Specification

## 1. D2 Hardware Scope (Strict Boundary)

1. **BLE Accelerometer:** Single 3-axis node inside foam-lined dummy component case (`KKMCN S5 / KSensor` candidate). Engineering target: `400 Hz`, `2.0s` event window (`0.5s` pre-trigger + `1.5s` post-trigger, `800` samples/axis). Advertisement-only messages are never classified as `NORMAL_HANDLING` or marked `ELIGIBLE`.
2. **GAO 217030 BLE Gateway:** Scans BLE advertisements and publishes JSON to local authenticated MQTT broker (`port 61613`, client `d2-gao217030-01`, QoS 0 on `d2/217030/advertisement`). Never acts as actuator controller.
3. **Arduino UNO R3 Controller:** Connected over USB serial using newline-delimited JSON (`HEARTBEAT`, `CMD`, `ACK`, `NACK`, `STATE`, `DONE`, `FAULT`).
   - `D9`: Inspection tray MG996R servo signal (powered from external regulated rail)
   - `D10`: Release gate MG996R servo signal (powered from external regulated rail)
   - `D2`: `SW1` — Tray OPEN position switch
   - `D3`: `SW2` — Release gate CLOSED position switch (no gate-OPEN switch exists)
   - `D4`: Manual RESET input
   - `D5`: E-stop auxiliary status input
4. **Hardwired Emergency Stop:** NC contact interrupts servo DC relay coil; auxiliary contact feeds `D5`. Software cannot bypass or reset E-stop.

## 2. Deterministic Safety Policy Rules

- **Rule A (Missing/Invalid Data or Identity):** Incomplete window, advertisement-only packet, clipped samples (`>= 7.8g`), stale (`>15s`), duplicate sequence, or unknown MAC → `INSPECTION_REQUIRED` (latched), gate remains CLOSED.
- **Rule B (Impact / Repeated Rough Handling):** `IMPACT` or `REPEATED_ROUGH_HANDLING` with uncalibrated score `>= 0.80` → latch `INSPECTION_REQUIRED`, auto-request `OPEN_INSPECTION_TRAY` once per session, keep gate CLOSED.
- **Rule C (Uncertain / Out-of-Range):** Out-of-range features or uncertain score → `REVIEW_REQUIRED`, human review requested, gate CLOSED.
- **Rule D (Normal Handling Eligibility):** `NORMAL_HANDLING >= 0.90`, complete 800-sample window, valid identity, no latch, healthy hardware → `ELIGIBLE` (never auto-opens gate).
- **Rule E (Latch Persistence):** Active `INSPECTION_REQUIRED` latch is never cleared by subsequent normal readings; requires explicit operator review + Manual Reset workflow.
- **5-Second Heartbeat Interlock:** Controller heartbeat age `> 5.0s` blocks new actuation, retains release inhibit, latches communication fault, and never auto-restarts on recovery.
