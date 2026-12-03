# Windows Deployment & Hardware Connection Guide

## 1. Windows USB Serial vs Docker Desktop Architecture

Docker Desktop on Windows runs Linux containers inside a lightweight Hyper-V / WSL2 VM. **Linux containers in Docker Desktop cannot automatically access Windows `COMx` USB serial ports.**

### Recommended Windows Station Topology
- **PostgreSQL 16:** Runs in Docker (`docker compose up -d postgres`).
- **Eclipse Mosquitto MQTT Broker (port 61613):** Runs in Docker (`docker compose up -d mosquitto`).
- **Python FastAPI Hardware Backend (`/backend`):** Runs **natively on Windows** in a Python virtual environment so `pyserial` can open `COM3` (or your assigned Arduino UNO R3 COM port) directly.
- **React Frontend:** Served locally (`npm run build && npm start` or `vite preview`) pointing `VITE_API_BASE_URL=http://localhost:8000`.

### Alternative: WSL2 + Docker USB Passthrough
If running the backend container inside Linux/WSL2 (`docker compose --profile linux-usb up -d`), attach the Arduino UNO USB device from an elevated Windows PowerShell using `usbipd-win`:
```powershell
usbipd list
usbipd bind --busid <BUSID>
usbipd attach --wsl --busid <BUSID>
```
The Arduino UNO will appear inside WSL2/Linux as `/dev/ttyACM0` (or `/dev/ttyUSB0`).

## 2. Step-by-Step Windows Setup

### A. Start PostgreSQL & MQTT in Docker
1. Create Mosquitto password file (anonymous access is disabled in `mosquitto/mosquitto.conf`):
   ```powershell
   docker run --rm -it eclipse-mosquitto:2.0 mosquitto_passwd -c -b /tmp/pwfile d2_station_svc YOUR_STRONG_MQTT_PASSWORD
   ```
2. Start database and broker:
   ```powershell
   docker compose up -d postgres mosquitto
   ```

### B. Configure Environment Secrets
Copy `.env.example` to `.env` and populate secrets (`D2_DATABASE_URL`, `D2_MQTT_USERNAME`, `D2_MQTT_PASSWORD`, `D2_SERIAL_PORT=COM3`, `D2_SERIAL_BAUD=115200`, `GEMINI_API_KEY`). Never commit `.env`.

### C. Start Native Windows Python Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### D. Database Backup Guidance
```powershell
pg_dump -h localhost -U d2_user -F c d2_inspection > d2_backup_$(Get-Date -Format yyyyMMdd).dump
```

## 3. Live Mode Commissioning Checklist
1. Verify physical MG996R servo external regulated power rail (do NOT power servos from UNO 5V/USB).
2. Verify hardwired E-stop NC loop cuts servo power when pressed and reports status on UNO `D5`.
3. Confirm `SW1` (Pin `D2`) closes only when inspection tray reaches physical OPEN position.
4. Confirm `SW2` (Pin `D3`) closes only when release gate reaches physical CLOSED position.
5. Confirm Arduino firmware baud rate matches `D2_SERIAL_BAUD` (`115200` default) and `HEARTBEAT` frames arrive every `1.0s`.
6. Verify GAO 217030 gateway authenticates to port `61613` with `d2-gao217030-01` and publishes to `d2/217030/advertisement`.
7. Test 5-second heartbeat timeout fault by unplugging USB serial and confirming actuation remains inhibited upon reconnection until manual reset.
