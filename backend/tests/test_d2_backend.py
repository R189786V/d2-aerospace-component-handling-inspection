import json
from datetime import datetime, timezone
import numpy as np

from app.services.pipeline import (
    D2HandlingClassifierService,
    evaluate_policy,
    extract_features,
)
from app.services.mqtt_gateway import GaoMqttGatewayService
from app.services.uno_serial import ArduinoUnoSerialService


def _make_samples(mode: str):
    samples = []
    for i in range(800):
        t = -0.5 + i / 400.0
        x, y, z = 0.01, 0.01, 1.0
        if mode == "IMPACT" and 0.0 <= t <= 0.08:
            z = 5.2
            x = 1.6
        elif mode == "ROUGH" and any(abs(t - c) < 0.03 for c in (0.05, 0.35, 0.65, 0.95)):
            z = 3.4
            x = 1.2
        samples.append({"seq": 1000 + i, "t_sec": t, "x": x, "y": y, "z": z})
    return samples


def test_python_pipeline_and_policy():
    clf = D2HandlingClassifierService()
    feats = []
    labels = []
    groups = []
    for idx in range(12):
        for label, mode in [("NORMAL_HANDLING", "NORMAL"), ("IMPACT", "IMPACT"), ("REPEATED_ROUGH_HANDLING", "ROUGH")]:
            fv = extract_features(_make_samples(mode))
            feats.append(fv.to_array())
            labels.append(label)
            groups.append(f"sess-{label}-{idx}")

    report = clf.train_session_grouped(np.array(feats), np.array(labels), np.array(groups))
    assert report["status"] == "DEMONSTRATION_ONLY"

    pol_hold = evaluate_policy(
        is_valid_window=False,
        validation_issues=["Incomplete window"],
        predicted_class="NORMAL_HANDLING",
        score=0.99,
        out_of_range=False,
        session_latch_active=False,
        hardware_healthy=True,
    )
    assert pol_hold["decision"] == "INSPECTION_REQUIRED"


def test_mqtt_gateway_validation():
    received = []
    gw = GaoMqttGatewayService(
        host="localhost",
        port=61613,
        username="svc",
        password="pw",
        gateway_id="d2-gao217030-01",
        adv_topic="d2/217030/advertisement",
        action_resp_topic="d2/217030/action-response",
        on_valid_advertisement=lambda p: received.append(p),
    )

    bad = gw.process_raw_payload("d2/217030/advertisement", "{invalid_json")
    assert bad["accepted"] is False

    now = datetime.now(timezone.utc).isoformat()
    good_payload = json.dumps({"mac": "C4:7C:8D:6A:11:01", "timestamp": now, "seq_start": 100})
    ok = gw.process_raw_payload("d2/217030/advertisement", good_payload)
    assert ok["accepted"] is True
    assert len(received) == 1

    dup = gw.process_raw_payload("d2/217030/advertisement", good_payload)
    assert dup["accepted"] is False


def test_uno_serial_safety_interlocks():
    uno = ArduinoUnoSerialService("COM3", 115200, heartbeat_timeout_sec=5.0)
    uno.state.connected = True
    uno.handle_incoming_line(json.dumps({"cat": "HEARTBEAT", "sw1": 0, "sw2": 1, "estop": 0}))

    blocked_gate = uno.send_command(
        command_id="CMD-1",
        command_type="SET_RELEASE_GATE",
        target_state="OPEN",
        decision="INSPECTION_REQUIRED",
        inspection_latch=True,
    )
    assert blocked_gate["accepted"] is False

    tray = uno.send_command(
        command_id="CMD-2",
        command_type="OPEN_INSPECTION_TRAY",
        target_state="OPEN",
        decision="INSPECTION_REQUIRED",
        inspection_latch=True,
    )
    assert tray["accepted"] is True
    uno.handle_incoming_line(json.dumps({"cat": "DONE", "cmd": "OPEN_INSPECTION_TRAY", "sw1_tray_open": 1}))
    assert uno.state.sw1_tray_open is True
