from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import DeclarativeBase, relationship


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Component(Base):
    __tablename__ = "components"

    id = Column(String(64), primary_key=True)
    component_code = Column(String(64), unique=True, nullable=False, index=True)
    name = Column(String(200), nullable=False)
    serial_number = Column(String(100), nullable=False, index=True)
    category = Column(String(100), nullable=False)
    status = Column(String(40), nullable=False, default="IDLE")
    current_decision = Column(String(40), nullable=False, default="REVIEW_REQUIRED")
    notes = Column(Text, default="")
    registration_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_handling_event_at = Column(DateTime(timezone=True), nullable=True)

    ble_device = relationship("BleDevice", back_populates="component", uselist=False)
    sessions = relationship("HandlingSession", back_populates="component")


class BleDevice(Base):
    __tablename__ = "ble_devices"

    id = Column(String(64), primary_key=True)
    sensor_mac = Column(String(32), unique=True, nullable=False, index=True)
    label = Column(String(80), nullable=False)
    model = Column(String(80), nullable=False, default="KKMCN S5 / KSensor")
    assigned_component_id = Column(
        String(64), ForeignKey("components.id"), unique=True, nullable=True
    )
    last_advertisement_at = Column(DateTime(timezone=True), nullable=True)
    last_raw_event_at = Column(DateTime(timezone=True), nullable=True)
    last_rssi = Column(Integer, nullable=True)
    verified_sample_rate_hz = Column(Integer, nullable=True)
    capability_status = Column(
        String(64), nullable=False, default="UNVERIFIED_ADVERTISEMENT_ONLY"
    )
    clipping_flag = Column(Boolean, default=False, nullable=False)

    component = relationship("Component", back_populates="ble_device")


class Gateway(Base):
    __tablename__ = "gateways"

    id = Column(String(64), primary_key=True)  # e.g. d2-gao217030-01
    model = Column(String(64), nullable=False, default="GAO 217030")
    connected = Column(Boolean, default=False, nullable=False)
    mqtt_connected = Column(Boolean, default=False, nullable=False)
    last_advertisement_at = Column(DateTime(timezone=True), nullable=True)
    last_message_at = Column(DateTime(timezone=True), nullable=True)
    last_rssi = Column(Integer, nullable=True)


class OperatorUser(Base):
    __tablename__ = "operator_users"

    id = Column(String(64), primary_key=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    display_name = Column(String(120), nullable=False)
    role = Column(String(24), nullable=False, default="OPERATOR")
    badge_id = Column(String(40), nullable=False)
    password_hash = Column(String(256), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class HandlingSession(Base):
    __tablename__ = "handling_sessions"

    id = Column(String(64), primary_key=True)
    component_id = Column(
        String(64), ForeignKey("components.id"), nullable=False, index=True
    )
    operator_id = Column(
        String(64), ForeignKey("operator_users.id"), nullable=False
    )
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    ended_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(32), nullable=False, default="ACTIVE")
    inspection_latch = Column(Boolean, default=False, nullable=False)
    latch_reason = Column(Text, nullable=True)
    tray_auto_requested = Column(Boolean, default=False, nullable=False)
    current_decision = Column(String(40), nullable=False, default="REVIEW_REQUIRED")
    reset_notes = Column(Text, nullable=True)
    reset_by_operator = Column(String(120), nullable=True)
    reset_at = Column(DateTime(timezone=True), nullable=True)

    component = relationship("Component", back_populates="sessions")


class RawEvent(Base):
    __tablename__ = "raw_events"
    __table_args__ = (Index("ix_raw_events_sensor_ts", "sensor_mac", "event_timestamp"),)

    id = Column(String(64), primary_key=True)
    session_id = Column(String(64), ForeignKey("handling_sessions.id"), nullable=True, index=True)
    component_id = Column(String(64), ForeignKey("components.id"), nullable=True, index=True)
    sensor_mac = Column(String(32), nullable=False)
    gateway_id = Column(String(64), nullable=False)
    rssi = Column(Integer, nullable=True)
    data_source = Column(String(16), nullable=False)  # DEMO | LIVE | REPLAY
    capture_kind = Column(String(32), nullable=False)
    sample_rate_hz = Column(Integer, nullable=True)
    actual_samples_per_axis = Column(Integer, nullable=False, default=0)
    pre_trigger_sec = Column(Float, nullable=False, default=0.0)
    post_trigger_sec = Column(Float, nullable=False, default=0.0)
    event_duration_sec = Column(Float, nullable=False, default=0.0)
    clipping_detected = Column(Boolean, default=False, nullable=False)
    sequence_start = Column(Integer, nullable=False, default=0)
    sequence_end = Column(Integer, nullable=False, default=0)
    identity_valid = Column(Boolean, default=False, nullable=False)
    is_complete_window = Column(Boolean, default=False, nullable=False)
    raw_gateway_payload = Column(JSON, nullable=False)
    event_timestamp = Column(DateTime(timezone=True), nullable=False)
    received_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AccelerationSample(Base):
    __tablename__ = "acceleration_samples"
    __table_args__ = (Index("ix_accel_event_seq", "event_id", "seq"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_id = Column(String(64), ForeignKey("raw_events.id"), nullable=False)
    seq = Column(Integer, nullable=False)
    t_sec = Column(Float, nullable=False)
    x = Column(Float, nullable=False)
    y = Column(Float, nullable=False)
    z = Column(Float, nullable=False)


class ExtractedFeature(Base):
    __tablename__ = "extracted_features"

    id = Column(String(64), primary_key=True)
    event_id = Column(String(64), ForeignKey("raw_events.id"), nullable=False, unique=True)
    feature_version = Column(String(32), nullable=False)
    peak_dynamic_accel_g = Column(Float, nullable=False)
    rms_accel_g = Column(Float, nullable=False)
    jerk_estimate_g_per_s = Column(Float, nullable=False)
    pulse_duration_ms = Column(Float, nullable=False)
    peak_count = Column(Integer, nullable=False)
    orientation_change_deg = Column(Float, nullable=False)
    out_of_range = Column(Boolean, default=False, nullable=False)
    computed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AiModelVersion(Base):
    __tablename__ = "ai_model_versions"

    version = Column(String(64), primary_key=True)
    feature_version = Column(String(32), nullable=False)
    algorithm = Column(String(64), nullable=False, default="RandomForestClassifier")
    status = Column(String(32), nullable=False, default="DEMONSTRATION_ONLY")
    calibration_status = Column(String(48), nullable=False, default="UNCALIBRATED_ESTIMATE")
    dataset_version = Column(String(64), nullable=False)
    class_counts = Column(JSON, nullable=False)
    confusion_matrix = Column(JSON, nullable=False)
    validation_metrics = Column(JSON, nullable=False)
    model_config = Column(JSON, nullable=False)
    trained_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AiPrediction(Base):
    __tablename__ = "ai_predictions"

    id = Column(String(64), primary_key=True)
    event_id = Column(String(64), ForeignKey("raw_events.id"), nullable=False)
    feature_id = Column(String(64), ForeignKey("extracted_features.id"), nullable=False)
    model_version = Column(String(64), ForeignKey("ai_model_versions.version"), nullable=False)
    predicted_class = Column(String(40), nullable=False)
    score = Column(Float, nullable=False)
    class_probabilities = Column(JSON, nullable=False)
    is_calibrated = Column(Boolean, default=False, nullable=False)
    explanation = Column(Text, nullable=False)
    analyzed_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class InspectionDecision(Base):
    __tablename__ = "inspection_decisions"

    id = Column(String(64), primary_key=True)
    session_id = Column(String(64), ForeignKey("handling_sessions.id"), nullable=True)
    event_id = Column(String(64), ForeignKey("raw_events.id"), nullable=False)
    prediction_id = Column(String(64), ForeignKey("ai_predictions.id"), nullable=False)
    decision = Column(String(40), nullable=False)
    rule_triggered = Column(String(48), nullable=False)
    reason = Column(Text, nullable=False)
    latch_active = Column(Boolean, default=False, nullable=False)
    evaluated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class InspectionRecord(Base):
    __tablename__ = "inspection_records"

    record_id = Column(String(64), primary_key=True)
    component_id = Column(String(64), ForeignKey("components.id"), nullable=False, index=True)
    session_id = Column(String(64), ForeignKey("handling_sessions.id"), nullable=False, index=True)
    event_id = Column(String(64), ForeignKey("raw_events.id"), nullable=False)
    decision_id = Column(String(64), ForeignKey("inspection_decisions.id"), nullable=False)
    handling_classification = Column(String(40), nullable=False)
    classification_score = Column(Float, nullable=False)
    ai_model_version = Column(String(64), nullable=False)
    decision = Column(String(40), nullable=False)
    decision_reason = Column(Text, nullable=False)
    event_data_quality = Column(String(40), nullable=False)
    tray_command = Column(String(40), nullable=True)
    command_id = Column(String(64), nullable=True)
    controller_ack = Column(String(32), nullable=False)
    physical_switch_confirmation = Column(String(120), nullable=False)
    release_gate_state = Column(String(40), nullable=False)
    e_stop_state = Column(String(40), nullable=False)
    visual_review_findings = Column(Text, default="")
    operator_notes = Column(Text, default="")
    operator_identity = Column(String(120), nullable=False)
    data_source = Column(String(16), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class CameraImage(Base):
    __tablename__ = "camera_images"

    id = Column(String(64), primary_key=True)
    component_id = Column(String(64), ForeignKey("components.id"), nullable=False, index=True)
    session_id = Column(String(64), ForeignKey("handling_sessions.id"), nullable=False, index=True)
    inspection_record_id = Column(String(64), ForeignKey("inspection_records.record_id"), nullable=True)
    capture_source = Column(String(16), nullable=False)  # WEBCAM | UPLOAD
    storage_path = Column(String(512), nullable=False)
    mime_type = Column(String(64), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    gemini_observations = Column(Text, nullable=True)
    manual_notes = Column(Text, default="")
    review_status = Column(String(48), nullable=False, default="PENDING")
    operator_id = Column(String(64), ForeignKey("operator_users.id"), nullable=False)
    captured_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class ControllerCommand(Base):
    __tablename__ = "controller_commands"

    command_id = Column(String(64), primary_key=True)
    session_id = Column(String(64), ForeignKey("handling_sessions.id"), nullable=True)
    component_id = Column(String(64), ForeignKey("components.id"), nullable=True)
    command_type = Column(String(40), nullable=False)
    target_state = Column(String(24), nullable=False)
    status = Column(String(24), nullable=False)
    reason = Column(Text, nullable=False)
    error_message = Column(Text, nullable=True)
    requested_by = Column(String(120), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)


class ControllerFeedback(Base):
    __tablename__ = "controller_feedback"

    id = Column(Integer, primary_key=True, autoincrement=True)
    command_id = Column(String(64), ForeignKey("controller_commands.command_id"), nullable=True, index=True)
    category = Column(String(16), nullable=False)  # HEARTBEAT|ACK|NACK|STATE|DONE|FAULT
    raw_json = Column(JSON, nullable=False)
    received_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class HardwareStatusHistory(Base):
    __tablename__ = "hardware_status_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    gateway_connected = Column(Boolean, nullable=False)
    mqtt_connected = Column(Boolean, nullable=False)
    arduino_connected = Column(Boolean, nullable=False)
    heartbeat_age_sec = Column(Float, nullable=False)
    sw1_tray_open = Column(Boolean, nullable=False)
    sw2_gate_closed = Column(Boolean, nullable=False)
    estop_active = Column(Boolean, nullable=False)
    recorded_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(64), primary_key=True)
    timestamp = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    actor = Column(String(120), nullable=False)
    role = Column(String(24), nullable=False)
    action = Column(String(64), nullable=False)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=False)
    detail = Column(Text, nullable=False)
    previous_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)


class ConfigurationSetting(Base):
    __tablename__ = "configuration_settings"

    key = Column(String(128), primary_key=True)
    value = Column(JSON, nullable=False)
    updated_by = Column(String(120), nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
