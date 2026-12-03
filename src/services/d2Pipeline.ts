import {
  AerospaceComponent,
  AiPrediction,
  BleDevice,
  ExtractedFeatures,
  HandlingClass,
  HandlingSession,
  HardwareState,
  InspectionDecision,
  PolicyEvaluation,
  RawSensorEvent,
} from '../types/d2';

export const FEATURE_EXTRACTION_VERSION = 'd2-feat-v1.2.0';
export const DEFAULT_MODEL_VERSION = 'd2-rf-v1.0-demo';

export interface EventValidationResult {
  isValid: boolean;
  isCompleteWindow: boolean;
  identityValid: boolean;
  componentId: string | null;
  clippingDetected: boolean;
  staleData: boolean;
  duplicateSequence: boolean;
  hasPreTriggerHistory: boolean;
  issues: string[];
  qualityBadge:
    | 'VALID_COMPLETE'
    | 'INCOMPLETE_WINDOW'
    | 'CLIPPED'
    | 'STALE_OR_DUPLICATE'
    | 'UNKNOWN_IDENTITY'
    | 'ADVERTISEMENT_ONLY';
}

export function validateAndAssociateEvent(
  event: RawSensorEvent,
  components: AerospaceComponent[],
  bleDevices: BleDevice[],
  hardware: HardwareState,
  previousEvents: RawSensorEvent[],
  nowMs: number = Date.now()
): EventValidationResult {
  const issues: string[] = [];

  // 1. Gateway and MQTT status checks
  if (!hardware.gateway.connected) {
    issues.push('GAO 217030 gateway disconnected — cannot verify fresh transport.');
  }
  if (!hardware.mqttBroker.connected) {
    issues.push('MQTT broker (port 61613) disconnected.');
  }

  // 2. Identity association
  const matchedDevice = bleDevices.find(
    (d) => d.sensorMac.toLowerCase() === event.sensorMac.toLowerCase()
  );
  const matchedComponent = matchedDevice
    ? components.find((c) => c.id === matchedDevice.assignedComponentId)
    : components.find(
        (c) => c.bleSensorMac?.toLowerCase() === event.sensorMac.toLowerCase()
      );

  const identityValid = Boolean(matchedDevice && matchedComponent);
  if (!identityValid) {
    issues.push(
      `Unknown or unassigned BLE sensor identity (${event.sensorMac}).`
    );
  }

  // 3. Stale data check (> 15 seconds old relative to processing time)
  const eventMs = Date.parse(event.eventTimestamp);
  const staleData = Number.isNaN(eventMs) || Math.abs(nowMs - eventMs) > 15_000;
  if (staleData) {
    issues.push('Stale event timestamp (>15s age or malformed timestamp).');
  }

  // 4. Duplicate sequence check
  const duplicateSequence = previousEvents.some(
    (prev) =>
      prev.id !== event.id &&
      prev.sensorMac.toLowerCase() === event.sensorMac.toLowerCase() &&
      prev.sequenceStart === event.sequenceStart &&
      prev.sequenceEnd === event.sequenceEnd &&
      prev.eventTimestamp === event.eventTimestamp
  );
  if (duplicateSequence) {
    issues.push(
      `Duplicate sequence window detected (${event.sequenceStart}..${event.sequenceEnd}).`
    );
  }

  // 5. Advertisement-only vs full 400 Hz 2.0s raw window (800 samples/axis)
  const isAdvertisementOnly = event.captureKind === 'BLE_ADVERTISEMENT_ONLY';
  if (isAdvertisementOnly) {
    issues.push(
      'Advertisement-only message received from GAO 217030; full 2.0s raw 400 Hz event history unavailable.'
    );
  }

  const hasPreTriggerHistory =
    !isAdvertisementOnly &&
    event.preTriggerSec >= 0.49 &&
    event.samples.some((s) => s.tSec <= -0.45);
  if (!isAdvertisementOnly && !hasPreTriggerHistory) {
    issues.push('Missing 0.5s pre-trigger acceleration history.');
  }

  const expectedSamples = 800;
  const isCompleteWindow =
    !isAdvertisementOnly &&
    event.samples.length >= expectedSamples &&
    event.eventDurationSec >= 1.95 &&
    hasPreTriggerHistory;

  if (!isAdvertisementOnly && !isCompleteWindow) {
    issues.push(
      `Incomplete event window: received ${event.samples.length}/${expectedSamples} samples per axis.`
    );
  }

  // 6. Clipping / saturation check (e.g., +/- 8g sensor rail)
  const clippingDetected =
    event.clippingDetected ||
    event.samples.some(
      (s) => Math.abs(s.x) >= 7.8 || Math.abs(s.y) >= 7.8 || Math.abs(s.z) >= 7.8
    );
  if (clippingDetected) {
    issues.push(
      'Accelerometer saturation / clipping detected (>= 7.8g rail).'
    );
  }

  // 7. Sequence continuity check
  let seqGap = false;
  for (let i = 1; i < event.samples.length; i++) {
    if (event.samples[i].seq !== event.samples[i - 1].seq + 1) {
      seqGap = true;
      break;
    }
  }
  if (seqGap) {
    issues.push('Sample sequence gap detected inside event window.');
  }

  let qualityBadge: EventValidationResult['qualityBadge'] = 'VALID_COMPLETE';
  if (!identityValid) qualityBadge = 'UNKNOWN_IDENTITY';
  else if (clippingDetected) qualityBadge = 'CLIPPED';
  else if (staleData || duplicateSequence) qualityBadge = 'STALE_OR_DUPLICATE';
  else if (isAdvertisementOnly) qualityBadge = 'ADVERTISEMENT_ONLY';
  else if (!isCompleteWindow || seqGap) qualityBadge = 'INCOMPLETE_WINDOW';

  const isValid =
    identityValid &&
    !staleData &&
    !duplicateSequence &&
    !isAdvertisementOnly &&
    isCompleteWindow &&
    !clippingDetected &&
    !seqGap;

  return {
    isValid,
    isCompleteWindow,
    identityValid,
    componentId: matchedComponent?.id ?? null,
    clippingDetected,
    staleData,
    duplicateSequence,
    hasPreTriggerHistory,
    issues,
    qualityBadge,
  };
}

export function extractFeatures(event: RawSensorEvent): ExtractedFeatures {
  const samples = event.samples;
  if (samples.length === 0) {
    return {
      id: `feat-${event.id}`,
      eventId: event.id,
      featureVersion: FEATURE_EXTRACTION_VERSION,
      peakDynamicAccelG: 0,
      rmsAccelG: 0,
      jerkEstimateGPerS: 0,
      pulseDurationMs: 0,
      peakCount: 0,
      orientationChangeDeg: 0,
      outOfRange: true,
      outOfRangeReasons: ['No raw acceleration samples available for feature extraction.'],
      computedAt: new Date().toISOString(),
    };
  }

  const dynMagnitudes: number[] = new Array(samples.length);
  let sumSq = 0;
  let peakDynamicAccelG = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const totalMag = Math.sqrt(s.x * s.x + s.y * s.y + s.z * s.z);
    const dyn = Math.abs(totalMag - 1.0);
    dynMagnitudes[i] = dyn;
    sumSq += dyn * dyn;
    if (dyn > peakDynamicAccelG) {
      peakDynamicAccelG = dyn;
    }
  }

  const rmsAccelG = Math.sqrt(sumSq / samples.length);

  // Jerk estimate max |da/dt|
  let jerkEstimateGPerS = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = Math.max(samples[i].tSec - samples[i - 1].tSec, 0.001);
    const dx = (samples[i].x - samples[i - 1].x) / dt;
    const dy = (samples[i].y - samples[i - 1].y) / dt;
    const dz = (samples[i].z - samples[i - 1].z) / dt;
    const jMag = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (jMag > jerkEstimateGPerS) {
      jerkEstimateGPerS = jMag;
    }
  }

  // Pulse duration above 0.65g dynamic threshold
  const pulseThreshold = 0.65;
  let activeSamples = 0;
  for (let i = 0; i < dynMagnitudes.length; i++) {
    if (dynMagnitudes[i] >= pulseThreshold) {
      activeSamples++;
    }
  }
  const samplePeriodMs =
    samples.length > 1
      ? ((samples[samples.length - 1].tSec - samples[0].tSec) /
          (samples.length - 1)) *
        1000
      : 2.5;
  const pulseDurationMs = activeSamples * samplePeriodMs;

  // Distinct dynamic peaks >= 1.15g separated by at least 24 samples (~60ms at 400Hz)
  const peakThreshold = 1.15;
  let peakCount = 0;
  let lastPeakIdx = -100;
  for (let i = 1; i < dynMagnitudes.length - 1; i++) {
    if (
      dynMagnitudes[i] >= peakThreshold &&
      dynMagnitudes[i] >= dynMagnitudes[i - 1] &&
      dynMagnitudes[i] >= dynMagnitudes[i + 1] &&
      i - lastPeakIdx >= 24
    ) {
      peakCount++;
      lastPeakIdx = i;
    }
  }

  // Orientation change between initial 100 samples and final 100 samples
  const headCount = Math.min(80, Math.floor(samples.length / 4));
  const tailStart = Math.max(0, samples.length - headCount);
  const avgVec = (start: number, end: number) => {
    let sx = 0,
      sy = 0,
      sz = 0;
    const count = Math.max(1, end - start);
    for (let i = start; i < end; i++) {
      sx += samples[i].x;
      sy += samples[i].y;
      sz += samples[i].z;
    }
    return { x: sx / count, y: sy / count, z: sz / count };
  };
  const v1 = avgVec(0, headCount);
  const v2 = avgVec(tailStart, samples.length);
  const n1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y + v1.z * v1.z) || 1;
  const n2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y + v2.z * v2.z) || 1;
  const cosTheta = Math.min(
    1,
    Math.max(-1, (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (n1 * n2))
  );
  const orientationChangeDeg = (Math.acos(cosTheta) * 180) / Math.PI;

  // Training-range checks
  const outOfRangeReasons: string[] = [];
  if (peakDynamicAccelG > 7.75) {
    outOfRangeReasons.push(
      `Peak dynamic acceleration (${peakDynamicAccelG.toFixed(2)}g) exceeds supported training envelope.`
    );
  }
  if (jerkEstimateGPerS > 2200) {
    outOfRangeReasons.push(
      `Jerk (${jerkEstimateGPerS.toFixed(0)} g/s) exceeds training envelope.`
    );
  }
  if (samples.length < 400) {
    outOfRangeReasons.push('Insufficient sample density for reliable feature extraction.');
  }

  return {
    id: `feat-${event.id}`,
    eventId: event.id,
    featureVersion: FEATURE_EXTRACTION_VERSION,
    peakDynamicAccelG: Number(peakDynamicAccelG.toFixed(3)),
    rmsAccelG: Number(rmsAccelG.toFixed(3)),
    jerkEstimateGPerS: Number(jerkEstimateGPerS.toFixed(1)),
    pulseDurationMs: Number(pulseDurationMs.toFixed(1)),
    peakCount,
    orientationChangeDeg: Number(orientationChangeDeg.toFixed(1)),
    outOfRange: outOfRangeReasons.length > 0,
    outOfRangeReasons,
    computedAt: new Date().toISOString(),
  };
}

/**
 * Deterministic Random Forest Ensemble (15 trees) for D2 3-class handling classification.
 * Runs identically for synthetic and real-hardware normalized events.
 * Outputs are uncalibrated demonstration estimates until independently calibrated.
 */
type TreeFn = (f: ExtractedFeatures) => HandlingClass;

const D2_RANDOM_FOREST_TREES: TreeFn[] = [
  (f) => {
    if (f.peakCount >= 3 && f.rmsAccelG >= 0.42) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.15 && f.jerkEstimateGPerS >= 180) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.peakCount >= 2 && f.pulseDurationMs >= 160) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.0 && f.peakCount === 1) return 'IMPACT';
    if (f.peakDynamicAccelG >= 2.4) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.rmsAccelG >= 0.48 && f.peakCount >= 2) return 'REPEATED_ROUGH_HANDLING';
    if (f.jerkEstimateGPerS >= 220 && f.peakCount <= 2) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.peakDynamicAccelG < 1.35 && f.rmsAccelG < 0.35 && f.peakCount <= 1) return 'NORMAL_HANDLING';
    if (f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 1.95) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.pulseDurationMs >= 210 && f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.3 && f.pulseDurationMs < 170) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.rmsAccelG < 0.28 && f.jerkEstimateGPerS < 140) return 'NORMAL_HANDLING';
    if (f.peakCount >= 3 && f.jerkEstimateGPerS >= 130) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.05) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.orientationChangeDeg >= 40 && f.peakDynamicAccelG < 1.4 && f.rmsAccelG < 0.32) {
      return 'NORMAL_HANDLING'; // controlled rotation
    }
    if (f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.1) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.jerkEstimateGPerS >= 260 && f.peakCount <= 1) return 'IMPACT';
    if (f.rmsAccelG >= 0.45 && f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.peakDynamicAccelG >= 1.85 && f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.1 && f.jerkEstimateGPerS >= 170) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.rmsAccelG < 0.32 && f.peakDynamicAccelG < 1.55) return 'NORMAL_HANDLING';
    if (f.peakCount >= 4) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 1.95) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.pulseDurationMs >= 180 && f.rmsAccelG >= 0.4) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.25) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.peakDynamicAccelG >= 1.95 && f.peakCount === 1 && f.jerkEstimateGPerS >= 190) return 'IMPACT';
    if (f.peakCount >= 3 && f.rmsAccelG >= 0.38) return 'REPEATED_ROUGH_HANDLING';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.peakDynamicAccelG < 1.45 && f.peakCount === 0) return 'NORMAL_HANDLING';
    if (f.peakCount >= 3) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.0) return 'IMPACT';
    return 'NORMAL_HANDLING';
  },
  (f) => {
    if (f.jerkEstimateGPerS < 150 && f.rmsAccelG < 0.33) return 'NORMAL_HANDLING';
    if (f.peakCount >= 3 && f.pulseDurationMs >= 150) return 'REPEATED_ROUGH_HANDLING';
    return 'IMPACT';
  },
  (f) => {
    if (f.peakCount >= 3 && f.rmsAccelG >= 0.44) return 'REPEATED_ROUGH_HANDLING';
    if (f.peakDynamicAccelG >= 2.1 && f.pulseDurationMs < 150) return 'IMPACT';
    if (f.peakDynamicAccelG < 1.6 && f.rmsAccelG < 0.36) return 'NORMAL_HANDLING';
    return 'IMPACT';
  },
];

export function classifyHandling(
  event: RawSensorEvent,
  validation: EventValidationResult,
  features: ExtractedFeatures,
  modelVersion: string = DEFAULT_MODEL_VERSION
): AiPrediction {
  if (!validation.isValid && validation.qualityBadge !== 'VALID_COMPLETE') {
    // Still compute diagnostic vote if samples exist, or mark INVALID_INPUT if no usable window
    if (event.samples.length < 400 || validation.clippingDetected) {
      return {
        id: `pred-${event.id}`,
        eventId: event.id,
        featureId: features.id,
        modelVersion,
        predictedClass: 'INVALID_INPUT',
        score: 0,
        isCalibrated: false,
        isDemonstrationOnly: true,
        classProbabilities: {
          NORMAL_HANDLING: 0,
          IMPACT: 0,
          REPEATED_ROUGH_HANDLING: 0,
        },
        treeVotes: 0,
        totalTrees: D2_RANDOM_FOREST_TREES.length,
        explanation:
          'Classification withheld: event window failed completeness, identity, or saturation validation.',
        analyzedAt: new Date().toISOString(),
      };
    }
  }

  const counts: Record<HandlingClass, number> = {
    NORMAL_HANDLING: 0,
    IMPACT: 0,
    REPEATED_ROUGH_HANDLING: 0,
  };

  for (const tree of D2_RANDOM_FOREST_TREES) {
    const vote = tree(features);
    counts[vote]++;
  }

  const total = D2_RANDOM_FOREST_TREES.length;
  const probs: Record<HandlingClass, number> = {
    NORMAL_HANDLING: Number((counts.NORMAL_HANDLING / total).toFixed(3)),
    IMPACT: Number((counts.IMPACT / total).toFixed(3)),
    REPEATED_ROUGH_HANDLING: Number(
      (counts.REPEATED_ROUGH_HANDLING / total).toFixed(3)
    ),
  };

  const sorted = (Object.entries(counts) as Array<[HandlingClass, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const [topClass, topVotes] = sorted[0];
  const score = probs[topClass];

  let explanation = '';
  if (topClass === 'NORMAL_HANDLING') {
    explanation = `Low dynamic peak (${features.peakDynamicAccelG}g), RMS (${features.rmsAccelG}g), and controlled jerk (${features.jerkEstimateGPerS} g/s) across ${features.orientationChangeDeg}° orientation shift.`;
  } else if (topClass === 'IMPACT') {
    explanation = `Single sharp dynamic impulse (${features.peakDynamicAccelG}g peak, ${features.jerkEstimateGPerS} g/s jerk, ${features.pulseDurationMs}ms pulse). Does not prove physical component damage.`;
  } else {
    explanation = `Multiple shock/jolt pulses (${features.peakCount} peaks, ${features.rmsAccelG}g RMS, ${features.pulseDurationMs}ms active duration). Requires physical tray inspection.`;
  }

  return {
    id: `pred-${event.id}`,
    eventId: event.id,
    featureId: features.id,
    modelVersion,
    predictedClass: topClass,
    score,
    isCalibrated: false,
    isDemonstrationOnly: true,
    classProbabilities: probs,
    treeVotes: topVotes,
    totalTrees: total,
    explanation,
    analyzedAt: new Date().toISOString(),
  };
}

export function evaluateDecisionPolicy(
  validation: EventValidationResult,
  features: ExtractedFeatures,
  prediction: AiPrediction,
  session: HandlingSession | null,
  hardware: HardwareState,
  thresholds: { impactThreshold: number; normalThreshold: number }
): PolicyEvaluation {
  const now = new Date().toISOString();

  // Rule E check: Existing inspection latch cannot be cleared by later normal readings
  if (session?.inspectionLatch) {
    return {
      id: `pol-${prediction.eventId}`,
      sessionId: session.id,
      eventId: prediction.eventId,
      predictionId: prediction.id,
      decision: 'INSPECTION_REQUIRED',
      ruleTriggered: 'RULE_E_LATCH_HELD',
      reason: `Active inspection latch remains held (${session.latchReason ?? 'prior inspection trigger'}). Later readings cannot auto-clear a latch.`,
      recommendedAction:
        'Complete visual/manual operator review and run the Manual Reset workflow to open a new session.',
      latchActive: true,
      autoTrayRequestTriggered: false,
      evaluatedAt: now,
    };
  }

  // Rule A: Missing/invalid event history, clipped data, stale/duplicate, or uncertain identity
  if (!validation.isValid) {
    return {
      id: `pol-${prediction.eventId}`,
      sessionId: session?.id ?? null,
      eventId: prediction.eventId,
      predictionId: prediction.id,
      decision: 'INSPECTION_REQUIRED',
      ruleTriggered: 'RULE_A_DATA_IDENTITY',
      reason: `Rule A Hold: ${validation.issues.join(' ')}`,
      recommendedAction:
        'Keep release gate CLOSED. Inspect component/sensor link and verify complete 2.0s / 800-sample acquisition.',
      latchActive: true,
      autoTrayRequestTriggered: false,
      evaluatedAt: now,
    };
  }

  // Rule B: IMPACT or REPEATED_ROUGH_HANDLING >= 0.80
  if (
    (prediction.predictedClass === 'IMPACT' ||
      prediction.predictedClass === 'REPEATED_ROUGH_HANDLING') &&
    prediction.score >= thresholds.impactThreshold
  ) {
    const shouldAutoTray = session ? !session.trayAutoRequested : true;
    return {
      id: `pol-${prediction.eventId}`,
      sessionId: session?.id ?? null,
      eventId: prediction.eventId,
      predictionId: prediction.id,
      decision: 'INSPECTION_REQUIRED',
      ruleTriggered: 'RULE_B_IMPACT_ROUGH',
      reason: `Rule B Trigger: ${prediction.predictedClass} uncalibrated score ${prediction.score.toFixed(2)} >= ${thresholds.impactThreshold.toFixed(2)} threshold.`,
      recommendedAction:
        'Latch INSPECTION_REQUIRED, keep release gate CLOSED, request OPEN_INSPECTION_TRAY once, and perform visual inspection.',
      latchActive: true,
      autoTrayRequestTriggered: shouldAutoTray,
      evaluatedAt: now,
    };
  }

  // Rule C: Uncertain class or out-of-range features
  if (
    features.outOfRange ||
    prediction.predictedClass !== 'NORMAL_HANDLING' ||
    prediction.score < thresholds.normalThreshold
  ) {
    const reasonParts: string[] = [];
    if (features.outOfRange) {
      reasonParts.push(features.outOfRangeReasons.join(' '));
    }
    if (prediction.predictedClass === 'NORMAL_HANDLING') {
      reasonParts.push(
        `NORMAL_HANDLING score (${prediction.score.toFixed(2)}) is below ${thresholds.normalThreshold.toFixed(2)} eligibility threshold.`
      );
    } else {
      reasonParts.push(
        `${prediction.predictedClass} score (${prediction.score.toFixed(2)}) below ${thresholds.impactThreshold.toFixed(2)} auto-latch threshold.`
      );
    }
    return {
      id: `pol-${prediction.eventId}`,
      sessionId: session?.id ?? null,
      eventId: prediction.eventId,
      predictionId: prediction.id,
      decision: 'REVIEW_REQUIRED',
      ruleTriggered: 'RULE_C_UNCERTAIN_OOR',
      reason: `Rule C Review: ${reasonParts.join(' ')}`,
      recommendedAction:
        'Keep release gate CLOSED. Escalate for operator/engineer manual review.',
      latchActive: false,
      autoTrayRequestTriggered: false,
      evaluatedAt: now,
    };
  }

  // Rule D: Normal handling >= 0.90 + complete history + valid identity + healthy hardware
  const hardwareHealthy =
    hardware.gateway.connected &&
    hardware.mqttBroker.connected &&
    hardware.arduino.connected &&
    !hardware.arduino.heartbeatTimeoutLatched &&
    !hardware.eStop.active;

  if (!hardwareHealthy) {
    const hwIssues: string[] = [];
    if (!hardware.gateway.connected) hwIssues.push('GAO gateway offline');
    if (!hardware.mqttBroker.connected) hwIssues.push('MQTT broker disconnected');
    if (!hardware.arduino.connected) hwIssues.push('Arduino UNO disconnected');
    if (hardware.arduino.heartbeatTimeoutLatched)
      hwIssues.push('Heartbeat >5s timeout latched');
    if (hardware.eStop.active) hwIssues.push('Hardwired E-stop active');

    return {
      id: `pol-${prediction.eventId}`,
      sessionId: session?.id ?? null,
      eventId: prediction.eventId,
      predictionId: prediction.id,
      decision: 'REVIEW_REQUIRED',
      ruleTriggered: 'RULE_C_UNCERTAIN_OOR',
      reason: `NORMAL_HANDLING score ${prediction.score.toFixed(2)} met threshold, but station hardware checks failed (${hwIssues.join(', ')}).`,
      recommendedAction:
        'Restore healthy hardware/comms and re-verify before permitting release request.',
      latchActive: false,
      autoTrayRequestTriggered: false,
      evaluatedAt: now,
    };
  }

  return {
    id: `pol-${prediction.eventId}`,
    sessionId: session?.id ?? null,
    eventId: prediction.eventId,
    predictionId: prediction.id,
    decision: 'ELIGIBLE',
    ruleTriggered: 'RULE_D_ELIGIBLE',
    reason: `Rule D Eligible: NORMAL_HANDLING score ${prediction.score.toFixed(2)} >= ${thresholds.normalThreshold.toFixed(2)}, complete 800-sample window, valid identity, healthy hardware.`,
    recommendedAction:
      'Release gate remains CLOSED. Operator may explicitly request gate release if required.',
    latchActive: false,
    autoTrayRequestTriggered: false,
    evaluatedAt: now,
  };
}

export function evaluateControllerSafetyGate(
  commandType: 'OPEN_INSPECTION_TRAY' | 'SET_RELEASE_GATE',
  targetState: 'OPEN' | 'CLOSED',
  hardware: HardwareState,
  activeDecision: InspectionDecision | null,
  inspectionLatch: boolean
): { allowed: boolean; blockReason: string | null } {
  if (hardware.eStop.active) {
    return {
      allowed: false,
      blockReason:
        'Hardwired E-STOP is active (D5 auxiliary input). Physical manual release required before any actuator command.',
    };
  }
  if (!hardware.arduino.connected) {
    return {
      allowed: false,
      blockReason: `Arduino UNO R3 USB serial (${hardware.arduino.comPort}) is disconnected.`,
    };
  }
  if (
    hardware.arduino.heartbeatTimeoutLatched ||
    hardware.arduino.heartbeatAgeSec > 5.0
  ) {
    return {
      allowed: false,
      blockReason: `PC/Controller heartbeat age (${hardware.arduino.heartbeatAgeSec.toFixed(1)}s) exceeded the 5.0s D2 safety limit. Fault latched.`,
    };
  }
  if (
    hardware.trayServo.state === 'MOVING_TO_OPEN' ||
    hardware.releaseGateServo.state === 'RELEASE_REQUESTED_UNCONFIRMED'
  ) {
    return {
      allowed: false,
      blockReason:
        'Single-servo-at-a-time interlock: wait until the active MG996R movement completes.',
    };
  }

  if (commandType === 'SET_RELEASE_GATE' && targetState === 'OPEN') {
    if (inspectionLatch || activeDecision === 'INSPECTION_REQUIRED') {
      return {
        allowed: false,
        blockReason:
          'Release gate fail-closed interlock: INSPECTION_REQUIRED latch is active.',
      };
    }
    if (activeDecision !== 'ELIGIBLE') {
      return {
        allowed: false,
        blockReason: `Release gate requires ELIGIBLE policy decision (current: ${activeDecision ?? 'NONE'}).`,
      };
    }
    if (hardware.releaseGateServo.releaseInhibited) {
      return {
        allowed: false,
        blockReason:
          hardware.releaseGateServo.inhibitReason ??
          'Release inhibit is active on controller.',
      };
    }
  }

  return { allowed: true, blockReason: null };
}
