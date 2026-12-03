from contextlib import asynccontextmanager
from datetime import datetime, timezone
import logging
import time
import uuid
from typing import Dict, List
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from .config import settings
from .db import engine, get_db
from .models import (
    AuditLog,
    Base,
    BleDevice,
    Component,
    ControllerCommand,
    HandlingSession,
    InspectionRecord,
)
from .schemas import (
    ComponentCreate,
    ComponentUpdate,
    ControllerCommandIn,
    NormalizedEventIn,
    SessionResetIn,
)
from .services.pipeline import D2HandlingClassifierService, evaluate_policy, extract_features
from .services.uno_serial import ArduinoUnoSerialService

logger = logging.getLogger("d2.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    for attempt in range(5):
        try:
            Base.metadata.create_all(bind=engine)
            logger.info("PostgreSQL schema verified.")
            break
        except Exception as exc:
            logger.warning("Waiting for PostgreSQL (%s/5): %s", attempt + 1, exc)
            time.sleep(2)
    yield


app = FastAPI(
    title="D2 Aerospace Component Handling Inspection API",
    version="1.0.0",
    description="FastAPI backend for D2 BLE accelerometer pipeline, Random Forest classifier, deterministic policy, GAO 217030 MQTT, and Arduino UNO R3 controller.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

classifier = D2HandlingClassifierService()
uno_service = ArduinoUnoSerialService(
    port=settings.serial_port,
    baud_rate=settings.serial_baud,
    heartbeat_timeout_sec=settings.heartbeat_timeout_sec,
)
ws_clients: List[WebSocket] = []


async def broadcast_ws(channel: str, data: Dict[str, object]) -> None:
    dead: List[WebSocket] = []
    for ws in ws_clients:
        try:
            await ws.send_json({"channel": channel, "payload": data})
        except Exception:
            dead.append(ws)
    for ws in dead:
        if ws in ws_clients:
            ws_clients.remove(ws)


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    return {
        "status": "ok",
        "station": settings.station_name,
        "operating_mode": settings.operating_mode,
        "database_connected": db_ok,
    }


@app.get("/api/components")
def list_components(db: Session = Depends(get_db)):
    return db.query(Component).order_by(Component.component_code.asc()).all()


@app.post("/api/components")
def create_component(payload: ComponentCreate, db: Session = Depends(get_db)):
    if db.query(Component).filter(Component.component_code == payload.component_code).first():
        raise HTTPException(status_code=409, detail="Duplicate component_code")
    if payload.ble_sensor_mac:
        existing_dev = (
            db.query(BleDevice)
            .filter(BleDevice.sensor_mac == payload.ble_sensor_mac, BleDevice.assigned_component_id.isnot(None))
            .first()
        )
        if existing_dev:
            raise HTTPException(status_code=409, detail="BLE sensor MAC already assigned")

    comp = Component(
        id=f"comp-{uuid.uuid4().hex[:10]}",
        component_code=payload.component_code,
        name=payload.name,
        serial_number=payload.serial_number,
        category=payload.category,
        notes=payload.notes,
    )
    db.add(comp)
    db.flush()
    if payload.ble_sensor_mac:
        dev = db.query(BleDevice).filter(BleDevice.sensor_mac == payload.ble_sensor_mac).first()
        if not dev:
            dev = BleDevice(
                id=f"ble-{uuid.uuid4().hex[:8]}",
                sensor_mac=payload.ble_sensor_mac,
                label=f"KKMCN-{payload.ble_sensor_mac[-5:]}",
                assigned_component_id=comp.id,
            )
            db.add(dev)
        else:
            dev.assigned_component_id = comp.id
    db.commit()
    db.refresh(comp)
    return comp


@app.get("/api/components/{comp_id}")
def get_component(comp_id: str, db: Session = Depends(get_db)):
    comp = db.query(Component).filter(Component.id == comp_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Component not found")
    return comp


@app.put("/api/components/{comp_id}")
def update_component(comp_id: str, payload: ComponentUpdate, db: Session = Depends(get_db)):
    comp = db.query(Component).filter(Component.id == comp_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Component not found")
    comp.name = payload.name
    comp.serial_number = payload.serial_number
    comp.category = payload.category
    comp.notes = payload.notes
    db.commit()
    db.refresh(comp)
    return comp


@app.get("/api/components/{comp_id}/history")
def component_history(comp_id: str, db: Session = Depends(get_db)):
    sessions = db.query(HandlingSession).filter(HandlingSession.component_id == comp_id).all()
    records = db.query(InspectionRecord).filter(InspectionRecord.component_id == comp_id).all()
    return {"sessions": sessions, "records": records}


@app.post("/api/sessions")
def create_session(component_id: str, operator_id: str, db: Session = Depends(get_db)):
    sess = HandlingSession(
        id=f"SESS-{uuid.uuid4().hex[:8].upper()}",
        component_id=component_id,
        operator_id=operator_id,
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return sess


@app.get("/api/sessions")
def list_sessions(db: Session = Depends(get_db)):
    return db.query(HandlingSession).order_by(HandlingSession.started_at.desc()).all()


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str, db: Session = Depends(get_db)):
    sess = db.query(HandlingSession).filter(HandlingSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.post("/api/sessions/{session_id}/reset")
def reset_session(session_id: str, body: SessionResetIn, db: Session = Depends(get_db)):
    if uno_service.state.estop_active:
        raise HTTPException(status_code=409, detail="Cannot reset while hardwired E-STOP is active")
    sess = db.query(HandlingSession).filter(HandlingSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    sess.status = "CLOSED_RESET"
    sess.ended_at = datetime.now(timezone.utc)
    sess.reset_notes = body.reset_notes
    sess.reset_by_operator = body.operator_name
    sess.reset_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            id=f"aud-{uuid.uuid4().hex[:10]}",
            actor=body.operator_name,
            role="OPERATOR",
            action="MANUAL_RESET_WORKFLOW",
            entity_type="HandlingSession",
            entity_id=session_id,
            detail=body.reset_notes,
        )
    )
    db.commit()
    return {"status": "reset_completed", "closed_session_id": session_id}


@app.post("/api/events")
def ingest_event(payload: NormalizedEventIn):
    samples = [s.model_dump() for s in payload.samples]
    feat = extract_features(samples)
    pred_cls, score, probs = classifier.predict(feat)
    is_complete = (
        payload.capture_kind == "RAW_EVENT_WINDOW"
        and len(samples) >= 800
        and payload.pre_trigger_sec >= 0.49
        and payload.event_duration_sec >= 1.95
    )
    issues = []
    if not is_complete:
        issues.append("Incomplete 2.0s / 800-sample event window.")
    policy = evaluate_policy(
        is_valid_window=is_complete,
        validation_issues=issues,
        predicted_class=pred_cls,
        score=score,
        out_of_range=feat.out_of_range,
        session_latch_active=False,
        hardware_healthy=uno_service.state.connected and not uno_service.state.estop_active,
        impact_threshold=settings.impact_threshold,
        normal_threshold=settings.normal_threshold,
    )
    return {
        "features": feat,
        "prediction": {"class": pred_cls, "score": score, "probabilities": probs},
        "policy": policy,
    }


@app.get("/api/hardware/status")
def hardware_status():
    uno_service.check_heartbeat_interlock()
    return {
        "arduino": {
            "connected": uno_service.state.connected,
            "com_port": uno_service.state.com_port,
            "heartbeat_age_sec": round(uno_service.heartbeat_age_sec(), 2),
            "heartbeat_timeout_latched": uno_service.state.heartbeat_timeout_latched,
            "estop_active": uno_service.state.estop_active,
            "sw1_tray_open": uno_service.state.sw1_tray_open,
            "sw2_gate_closed": uno_service.state.sw2_gate_closed,
        }
    }


@app.post("/api/hardware/commands")
def issue_hardware_command(cmd: ControllerCommandIn, db: Session = Depends(get_db)):
    sess = (
        db.query(HandlingSession).filter(HandlingSession.id == cmd.session_id).first()
        if cmd.session_id
        else None
    )
    result = uno_service.send_command(
        command_id=cmd.command_id,
        command_type=cmd.command_type,
        target_state=cmd.target_state,
        decision=sess.current_decision if sess else "REVIEW_REQUIRED",
        inspection_latch=sess.inspection_latch if sess else True,
    )
    if not result["accepted"]:
        raise HTTPException(status_code=409, detail=result["reason"])

    db.add(
        ControllerCommand(
            command_id=cmd.command_id,
            session_id=cmd.session_id,
            command_type=cmd.command_type,
            target_state=cmd.target_state,
            status=result["status"],
            reason=cmd.reason,
            requested_by=cmd.requested_by,
        )
    )
    db.commit()
    return result


@app.post("/api/visual-inspections/upload")
async def upload_visual_image(file: UploadFile = File(...)):
    allowed = {"image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=400, detail="Unsupported image type")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image exceeds 5 MB limit")
    return {"filename": file.filename, "size_bytes": len(content), "mime_type": file.content_type}


@app.get("/api/inspection-records")
def list_records(db: Session = Depends(get_db)):
    return db.query(InspectionRecord).order_by(InspectionRecord.created_at.desc()).all()


@app.get("/api/inspection-records/export", response_class=PlainTextResponse)
def export_records_csv(db: Session = Depends(get_db)):
    rows = db.query(InspectionRecord).order_by(InspectionRecord.created_at.desc()).all()
    lines = ["record_id,component_id,session_id,classification,score,decision,created_at"]
    for r in rows:
        lines.append(
            f"{r.record_id},{r.component_id},{r.session_id},{r.handling_classification},{r.classification_score},{r.decision},{r.created_at.isoformat()}"
        )
    return "\n".join(lines)


@app.websocket("/ws/telemetry")
async def websocket_telemetry(websocket: WebSocket):
    await websocket.accept()
    ws_clients.append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        if websocket in ws_clients:
            ws_clients.remove(websocket)
