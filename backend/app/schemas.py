from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ComponentCreate(BaseModel):
    component_code: str = Field(..., min_length=2, max_length=64)
    name: str = Field(..., min_length=2, max_length=200)
    serial_number: str = Field(..., min_length=2, max_length=100)
    category: str = Field(default="Aerospace Subassembly", max_length=100)
    ble_sensor_mac: Optional[str] = Field(default=None, max_length=32)
    notes: str = Field(default="", max_length=2000)


class ComponentUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    serial_number: str = Field(..., min_length=2, max_length=100)
    category: str = Field(..., max_length=100)
    ble_sensor_mac: Optional[str] = Field(default=None, max_length=32)
    notes: str = Field(default="", max_length=2000)


class AccelSampleIn(BaseModel):
    seq: int
    t_sec: float
    x: float
    y: float
    z: float


class NormalizedEventIn(BaseModel):
    sensor_mac: str
    gateway_id: str = "d2-gao217030-01"
    rssi: Optional[int] = None
    event_timestamp: str
    data_source: Literal["DEMO", "LIVE", "REPLAY"] = "LIVE"
    capture_kind: Literal["RAW_EVENT_WINDOW", "BLE_ADVERTISEMENT_ONLY"] = "RAW_EVENT_WINDOW"
    sample_rate_hz: Optional[int] = None
    pre_trigger_sec: float = 0.0
    post_trigger_sec: float = 0.0
    event_duration_sec: float = 0.0
    raw_gateway_payload: Dict[str, Any] = Field(default_factory=dict)
    samples: List[AccelSampleIn] = Field(default_factory=list)


class SessionResetIn(BaseModel):
    reset_notes: str = Field(..., min_length=3, max_length=1000)
    operator_name: str = Field(default="Operator", max_length=120)


class ControllerCommandIn(BaseModel):
    command_id: str = Field(..., min_length=4, max_length=64)
    command_type: Literal["OPEN_INSPECTION_TRAY", "SET_RELEASE_GATE"]
    target_state: Literal["OPEN", "CLOSED"]
    reason: str = Field(..., min_length=3, max_length=500)
    session_id: Optional[str] = None
    requested_by: str = "Operator"
