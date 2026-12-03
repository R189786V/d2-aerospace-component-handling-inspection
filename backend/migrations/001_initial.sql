-- D2 Aerospace Component Handling Inspection — PostgreSQL Initial Schema
CREATE TABLE IF NOT EXISTS components (
  id VARCHAR(64) PRIMARY KEY,
  component_code VARCHAR(64) UNIQUE NOT NULL,
  name VARCHAR(200) NOT NULL,
  serial_number VARCHAR(100) NOT NULL,
  category VARCHAR(100) NOT NULL,
  status VARCHAR(40) NOT NULL,
  current_decision VARCHAR(40) NOT NULL,
  notes TEXT DEFAULT '',
  registration_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_handling_event_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ble_devices (
  id VARCHAR(64) PRIMARY KEY,
  sensor_mac VARCHAR(32) UNIQUE NOT NULL,
  label VARCHAR(80) NOT NULL,
  model VARCHAR(80) NOT NULL,
  assigned_component_id VARCHAR(64) UNIQUE REFERENCES components(id),
  last_advertisement_at TIMESTAMPTZ,
  last_raw_event_at TIMESTAMPTZ,
  last_rssi INTEGER,
  verified_sample_rate_hz INTEGER,
  capability_status VARCHAR(64) NOT NULL,
  clipping_flag BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS gateways (
  id VARCHAR(64) PRIMARY KEY,
  model VARCHAR(64) NOT NULL,
  connected BOOLEAN NOT NULL DEFAULT FALSE,
  mqtt_connected BOOLEAN NOT NULL DEFAULT FALSE,
  last_advertisement_at TIMESTAMPTZ,
  last_message_at TIMESTAMPTZ,
  last_rssi INTEGER
);
