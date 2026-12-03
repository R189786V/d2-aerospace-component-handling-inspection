import json
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Optional, Set
import serial


@dataclass
class UnoControllerState:
    connected: bool = False
    com_port: str = "COM3"
    baud_rate: int = 115200
    last_heartbeat_mono: float = 0.0
    heartbeat_timeout_latched: bool = False
    sw1_tray_open: bool = False
    sw2_gate_closed: bool = True
    estop_active: bool = False
    active_servo_moving: bool = False
    release_inhibited: bool = False
    fault_state: Optional[str] = None
    seen_command_ids: Set[str] = field(default_factory=set)


class ArduinoUnoSerialService:
    """
    Dedicated USB serial service for Arduino UNO R3 using newline-delimited JSON.
    Enforces D2 5-second heartbeat-age rule, single-servo mutual exclusion,
    unique command IDs, E-stop interlock, and fail-closed release gate logic.
    """

    def __init__(self, port: str, baud_rate: int, heartbeat_timeout_sec: float = 5.0) -> None:
        self.port = port
        self.baud_rate = baud_rate
        self.heartbeat_timeout_sec = heartbeat_timeout_sec
        self.serial_conn: Optional[serial.Serial] = None
        self.state = UnoControllerState(com_port=port, baud_rate=baud_rate)

    def connect(self) -> None:
        self.serial_conn = serial.Serial(self.port, self.baud_rate, timeout=1.0)
        self.state.connected = True
        self.state.last_heartbeat_mono = time.monotonic()

    def disconnect(self) -> None:
        if self.serial_conn and self.serial_conn.is_open:
            self.serial_conn.close()
        self.state.connected = False

    def heartbeat_age_sec(self) -> float:
        if self.state.last_heartbeat_mono <= 0:
            return 999.0
        return time.monotonic() - self.state.last_heartbeat_mono

    def check_heartbeat_interlock(self) -> None:
        if self.heartbeat_age_sec() > self.heartbeat_timeout_sec:
            self.state.heartbeat_timeout_latched = True
            self.state.release_inhibited = True
            self.state.fault_state = "HEARTBEAT_TIMEOUT_OVER_5S"

    def validate_command(
        self,
        *,
        command_id: str,
        command_type: str,
        target_state: str,
        decision: str,
        inspection_latch: bool,
    ) -> Optional[str]:
        self.check_heartbeat_interlock()
        if command_id in self.state.seen_command_ids:
            return f"Duplicate command_id rejected: {command_id}"
        if self.state.estop_active:
            return "Hardwired E-STOP active on D5. Manual physical release required."
        if not self.state.connected:
            return f"Arduino UNO USB serial ({self.state.com_port}) disconnected."
        if self.state.heartbeat_timeout_latched:
            return "Controller heartbeat age exceeded 5.0s D2 limit. Fault latched."
        if self.state.active_servo_moving:
            return "Single-servo-at-a-time interlock: another MG996R servo is moving."
        if command_type == "SET_RELEASE_GATE" and target_state == "OPEN":
            if inspection_latch or decision != "ELIGIBLE" or self.state.release_inhibited:
                return f"Release gate fail-closed interlock active (decision={decision}, latch={inspection_latch})."
        return None

    def send_command(
        self,
        *,
        command_id: str,
        command_type: str,
        target_state: str,
        decision: str,
        inspection_latch: bool,
    ) -> Dict[str, Any]:
        block_reason = self.validate_command(
            command_id=command_id,
            command_type=command_type,
            target_state=target_state,
            decision=decision,
            inspection_latch=inspection_latch,
        )
        if block_reason:
            return {"accepted": False, "status": "REJECTED", "reason": block_reason}

        self.state.seen_command_ids.add(command_id)
        self.state.active_servo_moving = True
        frame = json.dumps(
            {
                "cat": "CMD",
                "cmd_id": command_id,
                "cmd": command_type,
                "target": target_state,
            }
        ) + "\n"
        if self.serial_conn and self.serial_conn.is_open:
            self.serial_conn.write(frame.encode("utf-8"))
        return {"accepted": True, "status": "SENT", "frame": frame.strip()}

    def handle_incoming_line(self, line: str) -> Dict[str, Any]:
        msg = json.loads(line)
        cat = msg.get("cat")
        if cat == "HEARTBEAT":
            self.state.last_heartbeat_mono = time.monotonic()
            self.state.sw1_tray_open = bool(msg.get("sw1", 0))
            self.state.sw2_gate_closed = bool(msg.get("sw2", 1))
            self.state.estop_active = bool(msg.get("estop", 0))
            # Do NOT auto-clear heartbeat_timeout_latched or restart actuators on recovery
        elif cat == "ACK":
            # ACK confirms firmware receipt only, NOT physical completion
            pass
        elif cat == "DONE":
            self.state.active_servo_moving = False
            if msg.get("cmd") == "OPEN_INSPECTION_TRAY":
                if not bool(msg.get("sw1_tray_open", 0)):
                    self.state.fault_state = "SW1_CONFIRMATION_MISSING"
                    self.state.release_inhibited = True
                else:
                    self.state.sw1_tray_open = True
            elif msg.get("cmd") == "SET_RELEASE_GATE":
                self.state.sw2_gate_closed = bool(msg.get("sw2_gate_closed", 0))
        elif cat in ("FAULT", "NACK"):
            self.state.active_servo_moving = False
            self.state.release_inhibited = True
            self.state.fault_state = str(msg.get("code", "CONTROLLER_FAULT"))
        return msg
