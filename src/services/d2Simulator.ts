import {
  AccelerationSample,
  RawSensorEvent,
  SimulatorScenarioId,
} from '../types/d2';

export interface ScenarioDescriptor {
  id: SimulatorScenarioId;
  label: string;
  category: 'HANDLING' | 'DATA_QUALITY' | 'HARDWARE_FAULT';
  expectedClassification: string;
  expectedDecision: string;
  expectedHardwareEffect: string;
  description: string;
}

export const SIMULATOR_SCENARIOS: ScenarioDescriptor[] = [
  {
    id: 'NORMAL_CARRYING',
    label: '01. Normal carrying',
    category: 'HANDLING',
    expectedClassification: 'NORMAL_HANDLING (>= 0.90)',
    expectedDecision: 'ELIGIBLE (Gate stays CLOSED)',
    expectedHardwareEffect: 'No tray actuation; release permitted only via explicit operator request.',
    description: 'Smooth walk and bench placement with gentle 0.12g gait oscillation inside 2.0s / 800-sample window.',
  },
  {
    id: 'CONTROLLED_ROTATION',
    label: '02. Controlled rotation',
    category: 'HANDLING',
    expectedClassification: 'NORMAL_HANDLING (>= 0.90)',
    expectedDecision: 'ELIGIBLE (Gate stays CLOSED)',
    expectedHardwareEffect: 'Slow 65° case tilt without impact spike; remains ELIGIBLE.',
    description: 'Deliberate orientation tilt across X/Z axes with low jerk and zero shock peaks.',
  },
  {
    id: 'PADDED_IMPACT',
    label: '03. Padded impact',
    category: 'HANDLING',
    expectedClassification: 'IMPACT (>= 0.80)',
    expectedDecision: 'INSPECTION_REQUIRED (Latched)',
    expectedHardwareEffect: 'Auto-requests OPEN_INSPECTION_TRAY once; SW1 confirms tray OPEN; gate remains CLOSED.',
    description: 'Single sharp 4.6g damped drop pulse at t=0.0s with 0.5s pre-trigger buffer intact.',
  },
  {
    id: 'REPEATED_ROUGH_HANDLING',
    label: '04. Repeated rough handling',
    category: 'HANDLING',
    expectedClassification: 'REPEATED_ROUGH_HANDLING (>= 0.80)',
    expectedDecision: 'INSPECTION_REQUIRED (Latched)',
    expectedHardwareEffect: 'Auto-requests OPEN_INSPECTION_TRAY once; SW1 confirms tray OPEN; gate remains CLOSED.',
    description: 'Four consecutive jolts (2.4g–3.2g) across 1.2s post-trigger window.',
  },
  {
    id: 'INCOMPLETE_EVENT_HISTORY',
    label: '05. Incomplete event history',
    category: 'DATA_QUALITY',
    expectedClassification: 'INVALID_INPUT (Adv-only / Partial)',
    expectedDecision: 'INSPECTION_REQUIRED (Rule A Hold)',
    expectedHardwareEffect: 'Never classified normal; gate stays CLOSED with missing-history warning.',
    description: 'GAO 217030 receives BLE advertisement without full 0.5s pre-trigger / 800-sample raw history.',
  },
  {
    id: 'CLIPPED_SENSOR_DATA',
    label: '06. Clipped sensor data',
    category: 'DATA_QUALITY',
    expectedClassification: 'INVALID_INPUT (Saturated >= 7.8g)',
    expectedDecision: 'INSPECTION_REQUIRED (Rule A Hold)',
    expectedHardwareEffect: 'Clipping flag raised; gate stays CLOSED; inspection required.',
    description: 'Severe shock saturates accelerometer axis at +/- 8.0g rail.',
  },
  {
    id: 'UNKNOWN_COMPONENT_IDENTITY',
    label: '07. Unknown component identity',
    category: 'DATA_QUALITY',
    expectedClassification: 'INVALID_INPUT (Unmapped MAC)',
    expectedDecision: 'INSPECTION_REQUIRED (Rule A Hold)',
    expectedHardwareEffect: 'Event flagged unknown MAC; gate remains fail-closed.',
    description: 'GAO gateway forwards advertisement from unregistered BLE MAC AA:BB:CC:99:88:77.',
  },
  {
    id: 'GATEWAY_OFFLINE',
    label: '08. Gateway offline',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'Hold / Transport Offline',
    expectedDecision: 'INSPECTION_REQUIRED / REVIEW_REQUIRED',
    expectedHardwareEffect: 'GAO 217030 marked OFFLINE; release inhibited.',
    description: 'Simulates loss of GAO 217030 BLE gateway link.',
  },
  {
    id: 'MQTT_CONNECTION_LOST',
    label: '09. MQTT connection lost',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'Hold / Broker Disconnected',
    expectedDecision: 'REVIEW_REQUIRED / Release Inhibited',
    expectedHardwareEffect: 'Local broker (port 61613) disconnected; release inhibited.',
    description: 'Simulates local MQTT broker interruption on port 61613.',
  },
  {
    id: 'ARDUINO_USB_DISCONNECTED',
    label: '10. Arduino USB disconnected',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'Hardware Fault',
    expectedDecision: 'Release Inhibited',
    expectedHardwareEffect: 'USB serial COM port offline; all servo commands blocked.',
    description: 'Simulates physical USB cable removal from Arduino UNO R3.',
  },
  {
    id: 'MISSING_SWITCH_FEEDBACK',
    label: '11. Missing position-switch feedback',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'IMPACT (>= 0.80)',
    expectedDecision: 'INSPECTION_REQUIRED (Controller Fault)',
    expectedHardwareEffect: 'CMD sent & ACK received, but SW1 never confirms; command times out and latches fault.',
    description: 'Tests ACK-is-not-completion rule when SW1 tray-OPEN switch fails to close.',
  },
  {
    id: 'ESTOP_ACTIVATED',
    label: '12. E-stop activated',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'Safety Interlock Active',
    expectedDecision: 'Actuation Blocked (Hardwired Stop)',
    expectedHardwareEffect: 'Pin D5 reports E-stop active; servo power cut; manual physical release required.',
    description: 'Simulates operator pressing hardwired emergency stop button.',
  },
  {
    id: 'CONTROLLER_HEARTBEAT_TIMEOUT',
    label: '13. Controller heartbeat timeout',
    category: 'HARDWARE_FAULT',
    expectedClassification: 'Comms Fault (>5s Heartbeat Age)',
    expectedDecision: 'Actuation Blocked + Release Inhibited',
    expectedHardwareEffect: 'Heartbeat age > 5.0s latches communication fault; does not auto-restart on recovery.',
    description: 'Simulates controller heartbeat stalling past the 5-second D2 safety limit.',
  },
];

// Deterministic pseudo-random helper so waveform traces look realistic and reproducible
function pseudoNoise(seed: number, idx: number): number {
  const v = Math.sin(seed * 12.9898 + idx * 78.233) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
}

export function generateSyntheticWindow(
  scenario: SimulatorScenarioId,
  sensorMac: string,
  componentId: string | null,
  sessionId: string | null,
  seqBase: number,
  seed: number = Date.now() % 10000
): RawSensorEvent {
  const nowIso = new Date().toISOString();
  const eventId = `evt-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  // Scenario 5: Incomplete event history (advertisement-only or truncated window)
  if (scenario === 'INCOMPLETE_EVENT_HISTORY') {
    const partialSamples: AccelerationSample[] = [];
    // Only 160 samples post-trigger, missing 0.5s pre-trigger
    for (let i = 0; i < 160; i++) {
      const tSec = Number((i / 400).toFixed(4));
      partialSamples.push({
        seq: seqBase + i,
        tSec,
        x: Number((0.04 + pseudoNoise(seed, i) * 0.03).toFixed(4)),
        y: Number((-0.02 + pseudoNoise(seed + 1, i) * 0.03).toFixed(4)),
        z: Number((1.0 + pseudoNoise(seed + 2, i) * 0.04).toFixed(4)),
      });
    }
    return {
      id: eventId,
      sessionId,
      componentId,
      sensorMac,
      gatewayId: 'd2-gao217030-01',
      rssi: -63,
      receivedAt: nowIso,
      eventTimestamp: nowIso,
      dataSource: 'DEMO',
      captureKind: 'BLE_ADVERTISEMENT_ONLY',
      sampleRateHz: null,
      expectedSamplesPerAxis: 800,
      actualSamplesPerAxis: 160,
      preTriggerSec: 0,
      postTriggerSec: 0.4,
      eventDurationSec: 0.4,
      hasPreTriggerHistory: false,
      isCompleteWindow: false,
      clippingDetected: false,
      sequenceStart: seqBase,
      sequenceEnd: seqBase + 159,
      sequenceValid: true,
      duplicateSequence: false,
      staleData: false,
      identityValid: Boolean(componentId),
      validationIssues: ['BLE advertisement only — missing 0.5s pre-trigger & full 800-sample window.'],
      rawGatewayPayload: {
        gateway_id: 'd2-gao217030-01',
        topic: 'd2/217030/advertisement',
        qos: 0,
        mac: sensorMac,
        rssi: -63,
        adv_type: 'KKMCN_S5_EVENT_HINT',
        raw_window_transferred: false,
        timestamp: nowIso,
        synthetic: true,
      },
      samples: partialSamples,
    };
  }

  const samples: AccelerationSample[] = [];
  const totalSamples = 800; // 400 Hz * 2.0s (-0.5s to +1.5s)
  let clippingDetected = false;

  for (let i = 0; i < totalSamples; i++) {
    const tSec = Number((-0.5 + i / 400).toFixed(4));
    let x = pseudoNoise(seed, i) * 0.025;
    let y = pseudoNoise(seed + 3, i) * 0.025;
    let z = 1.0 + pseudoNoise(seed + 7, i) * 0.025;

    if (scenario === 'NORMAL_CARRYING') {
      x += 0.07 * Math.sin(2 * Math.PI * 1.8 * tSec);
      y += 0.05 * Math.cos(2 * Math.PI * 1.8 * tSec);
      z += 0.09 * Math.sin(2 * Math.PI * 3.6 * tSec);
    } else if (scenario === 'CONTROLLED_ROTATION') {
      // Smooth rotation of gravity vector from Z toward X across t=0..1.0s
      const alpha = tSec < 0 ? 0 : tSec > 1.0 ? 1 : tSec;
      const angle = (alpha * 65 * Math.PI) / 180;
      x += Math.sin(angle);
      z = Math.cos(angle) + pseudoNoise(seed + 7, i) * 0.02;
    } else if (scenario === 'PADDED_IMPACT' || scenario === 'MISSING_SWITCH_FEEDBACK') {
      // Single damped impact pulse right at trigger t=0.00..0.09s
      if (tSec >= 0 && tSec <= 0.14) {
        const env = Math.exp(-tSec / 0.032) * Math.sin((Math.PI * tSec) / 0.045);
        z += 4.65 * Math.abs(env) + 1.1 * Math.exp(-tSec / 0.025);
        x += 1.65 * env;
        y += 1.15 * env;
      }
    } else if (scenario === 'REPEATED_ROUGH_HANDLING') {
      // Four distinct jolt pulses between t=0.0 and t=1.15s
      const centers = [0.02, 0.31, 0.64, 0.96];
      for (let c = 0; c < centers.length; c++) {
        const dt = tSec - centers[c];
        if (dt >= 0 && dt <= 0.15) {
          const amp = 3.8 + (c % 2) * 0.7;
          const pulse = Math.exp(-dt / 0.045) * Math.sin((Math.PI * dt) / 0.06);
          z += amp * Math.abs(pulse) + 0.65 * Math.exp(-dt / 0.035);
          x += (amp * 0.6) * pulse;
          y += (amp * 0.45) * Math.cos(dt * 42);
        }
      }
    } else if (scenario === 'CLIPPED_SENSOR_DATA') {
      if (tSec >= 0 && tSec <= 0.07) {
        z = 8.0; // saturated rail
        x = -7.95;
        y = 5.4;
        clippingDetected = true;
      }
    }

    samples.push({
      seq: seqBase + i,
      tSec,
      x: Number(x.toFixed(4)),
      y: Number(y.toFixed(4)),
      z: Number(z.toFixed(4)),
    });
  }

  const effectiveMac =
    scenario === 'UNKNOWN_COMPONENT_IDENTITY' ? 'AA:BB:CC:99:88:77' : sensorMac;

  return {
    id: eventId,
    sessionId: scenario === 'UNKNOWN_COMPONENT_IDENTITY' ? null : sessionId,
    componentId: scenario === 'UNKNOWN_COMPONENT_IDENTITY' ? null : componentId,
    sensorMac: effectiveMac,
    gatewayId: 'd2-gao217030-01',
    rssi: -58,
    receivedAt: nowIso,
    eventTimestamp: nowIso,
    dataSource: 'DEMO',
    captureKind: 'RAW_EVENT_WINDOW',
    sampleRateHz: 400,
    expectedSamplesPerAxis: 800,
    actualSamplesPerAxis: samples.length,
    preTriggerSec: 0.5,
    postTriggerSec: 1.5,
    eventDurationSec: 2.0,
    hasPreTriggerHistory: true,
    isCompleteWindow: true,
    clippingDetected,
    sequenceStart: seqBase,
    sequenceEnd: seqBase + totalSamples - 1,
    sequenceValid: true,
    duplicateSequence: false,
    staleData: false,
    identityValid: scenario !== 'UNKNOWN_COMPONENT_IDENTITY' && Boolean(componentId),
    validationIssues: [],
    rawGatewayPayload: {
      gateway_id: 'd2-gao217030-01',
      topic: 'd2/217030/advertisement',
      qos: 0,
      mac: effectiveMac,
      rssi: -58,
      seq_start: seqBase,
      seq_end: seqBase + totalSamples - 1,
      sample_rate_hz: 400,
      window_sec: 2.0,
      timestamp: nowIso,
      synthetic: true,
    },
    samples,
  };
}
