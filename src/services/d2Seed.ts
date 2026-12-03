import {
  AerospaceComponent,
  AiModelVersion,
  AppSettings,
  BleDevice,
  D2SystemState,
  HandlingSession,
  HardwareState,
  OperatorUser,
} from '../types/d2';
import {
  classifyHandling,
  DEFAULT_MODEL_VERSION,
  evaluateDecisionPolicy,
  extractFeatures,
  FEATURE_EXTRACTION_VERSION,
  validateAndAssociateEvent,
} from './d2Pipeline';
import { generateSyntheticWindow } from './d2Simulator';

export function createInitialSeedState(): D2SystemState {
  const now = new Date();
  const nowIso = now.toISOString();
  const tMinus12m = new Date(now.getTime() - 12 * 60_000).toISOString();
  const tMinus3m = new Date(now.getTime() - 3 * 60_000).toISOString();

  const users: OperatorUser[] = [
    {
      id: 'usr-op-1',
      username: 'e.miller',
      displayName: 'Elena Miller',
      role: 'OPERATOR',
      badgeId: 'D2-OP-104',
    },
    {
      id: 'usr-admin-1',
      username: 'm.chen',
      displayName: 'Marcus Chen',
      role: 'ADMIN',
      badgeId: 'D2-ADM-012',
    },
  ];

  const settings: AppSettings = {
    stationName: 'D2-BAY-01 (Bristol Demonstrator)',
    operatingMode: 'DEMO',
    dateTimeFormat: 'ISO_24H',
    retentionDays: 90,
    mqttHost: 'localhost',
    mqttPort: 61613,
    mqttUsername: 'd2_station_svc',
    mqttPasswordSet: true,
    mqttTopicAdvertisement: 'd2/217030/advertisement',
    mqttTopicActionResponse: 'd2/217030/action-response',
    mqttTopicBeaconCommand: 'd2/217030/beacon-command',
    serialComPort: 'COM3',
    serialBaudRate: 115200,
    heartbeatIntervalSec: 1.0,
    heartbeatTimeoutSec: 5.0,
    impactThreshold: 0.8,
    normalThreshold: 0.9,
    geminiVisualEnabled: true,
    cameraImageRetentionDays: 30,
    manualReviewFallback: true,
  };

  const components: AerospaceComponent[] = [
    {
      id: 'comp-001',
      componentCode: 'D2-AVN-001',
      name: 'Dummy Avionics Inertial Unit (Case A)',
      serialNumber: 'SN-D2-2026-001',
      category: 'Avionics Module (Foam-Lined)',
      bleDeviceId: 'ble-001',
      bleSensorMac: 'C4:7C:8D:6A:11:01',
      registrationDate: tMinus12m,
      status: 'ACTIVE_MONITORING',
      currentDecision: 'ELIGIBLE',
      lastHandlingEventAt: tMinus3m,
      notes: 'Primary demonstrator dummy payload inside closed-cell foam transit enclosure.',
    },
    {
      id: 'comp-002',
      componentCode: 'D2-OPT-002',
      name: 'Dummy Optical Gimbal Housing (Case B)',
      serialNumber: 'SN-D2-2026-002',
      category: 'Optical Payload (Foam-Lined)',
      bleDeviceId: 'ble-002',
      bleSensorMac: 'C4:7C:8D:6A:11:02',
      registrationDate: tMinus12m,
      status: 'IDLE',
      currentDecision: 'REVIEW_REQUIRED',
      lastHandlingEventAt: tMinus12m,
      notes: 'Secondary test case staged on shelf; pending routine session initialization.',
    },
    {
      id: 'comp-003',
      componentCode: 'D2-ACT-003',
      name: 'Dummy Servo Manifold Assembly (Case C)',
      serialNumber: 'SN-D2-2026-003',
      category: 'Flight Control Subassembly',
      bleDeviceId: 'ble-003',
      bleSensorMac: 'C4:7C:8D:6A:11:03',
      registrationDate: tMinus12m,
      status: 'IDLE',
      currentDecision: 'ELIGIBLE',
      lastHandlingEventAt: null,
      notes: 'Baseline spare dummy component for multi-operator collection.',
    },
  ];

  const bleDevices: BleDevice[] = [
    {
      id: 'ble-001',
      sensorMac: 'C4:7C:8D:6A:11:01',
      label: 'KKMCN-S5-A101',
      model: 'KKMCN S5 / KSensor',
      assignedComponentId: 'comp-001',
      lastAdvertisementAt: nowIso,
      lastRawEventAt: nowIso,
      lastRssi: -58,
      verifiedSampleRateHz: 400,
      capabilityStatus: 'DEMO_RAW_400HZ_STREAM',
      clippingFlag: false,
    },
    {
      id: 'ble-002',
      sensorMac: 'C4:7C:8D:6A:11:02',
      label: 'KKMCN-S5-B202',
      model: 'KKMCN S5 / KSensor',
      assignedComponentId: 'comp-002',
      lastAdvertisementAt: tMinus12m,
      lastRawEventAt: null,
      lastRssi: -69,
      verifiedSampleRateHz: null,
      capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY',
      clippingFlag: false,
    },
    {
      id: 'ble-003',
      sensorMac: 'C4:7C:8D:6A:11:03',
      label: 'KKMCN-S5-C303',
      model: 'KKMCN S5 / KSensor',
      assignedComponentId: 'comp-003',
      lastAdvertisementAt: null,
      lastRawEventAt: null,
      lastRssi: null,
      verifiedSampleRateHz: null,
      capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY',
      clippingFlag: false,
    },
    {
      id: 'ble-004',
      sensorMac: 'C4:7C:8D:6A:11:04',
      label: 'KKMCN-S5-SPARE',
      model: 'KKMCN S5 / KSensor',
      assignedComponentId: null,
      lastAdvertisementAt: null,
      lastRawEventAt: null,
      lastRssi: null,
      verifiedSampleRateHz: null,
      capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY',
      clippingFlag: false,
    },
  ];

  const hardware: HardwareState = {
    dataSource: 'DEMO',
    gateway: {
      id: 'd2-gao217030-01',
      connected: true,
      mqttConnected: true,
      lastAdvertisementAt: nowIso,
      lastMessageAt: nowIso,
      rssi: -58,
    },
    mqttBroker: {
      host: 'localhost',
      port: 61613,
      connected: true,
      authenticated: true,
      anonymousDisabled: true,
      publishedCount: 4,
      receivedCount: 18,
      lastReceivedTopic: 'd2/217030/advertisement',
      lastReceivedAt: nowIso,
      subscriptions: ['d2/217030/advertisement', 'd2/217030/action-response'],
    },
    arduino: {
      connected: true,
      comPort: 'COM3',
      baudRate: 115200,
      firmwareVersion: 'd2-uno-fw-0.9-demo',
      lastHeartbeatAt: nowIso,
      heartbeatAgeSec: 0.2,
      heartbeatTimeoutLatched: false,
      lastResponseAt: nowIso,
      lastMessage: '{"cat":"HEARTBEAT","uptime_ms":42100,"sw1":0,"sw2":1,"estop":0}',
      faultState: null,
      pinMapping: [
        { pin: 'D9', role: 'Inspection tray MG996R servo signal' },
        { pin: 'D10', role: 'Release gate MG996R servo signal' },
        { pin: 'D2', role: 'SW1 — Tray OPEN position switch' },
        { pin: 'D3', role: 'SW2 — Release gate CLOSED position switch' },
        { pin: 'D4', role: 'Manual RESET input' },
        { pin: 'D5', role: 'E-stop auxiliary status input' },
        { pin: 'USB', role: 'AI computer serial connection (newline-delimited JSON)' },
      ],
    },
    trayServo: {
      pin: 'D9',
      state: 'IDLE_HOME',
      currentCommandId: null,
      lastCommandId: null,
      ackState: 'NONE',
      timeoutOrFault: null,
    },
    releaseGateServo: {
      pin: 'D10',
      state: 'CLOSED',
      currentCommandId: null,
      lastCommandId: null,
      ackState: 'NONE',
      releaseInhibited: false,
      inhibitReason: null,
    },
    switches: {
      sw1TrayOpenConfirmed: false,
      sw2GateClosedConfirmed: true,
    },
    eStop: {
      pin: 'D5',
      active: false,
      faultText: null,
      hardwiredNotice:
        'Hardwired NC relay-coil circuit removes MG996R servo power. Physical release required.',
    },
  };

  const session1: HandlingSession = {
    id: 'SESS-2026-001',
    componentId: 'comp-001',
    operatorId: 'usr-op-1',
    startedAt: tMinus3m,
    endedAt: null,
    status: 'ACTIVE',
    inspectionLatch: false,
    latchReason: null,
    trayAutoRequested: false,
    currentDecision: 'ELIGIBLE',
    latestClassification: 'NORMAL_HANDLING',
    latestScore: 1.0,
    resetNotes: null,
    resetByOperator: null,
    resetAt: null,
  };

  // Run one genuine synthetic NORMAL_CARRYING event through the real D2 pipeline for initial state
  const seedEvent = generateSyntheticWindow(
    'NORMAL_CARRYING',
    'C4:7C:8D:6A:11:01',
    'comp-001',
    session1.id,
    1000,
    4201
  );
  const validation = validateAndAssociateEvent(
    seedEvent,
    components,
    bleDevices,
    hardware,
    []
  );
  const feat = extractFeatures(seedEvent);
  const pred = classifyHandling(seedEvent, validation, feat, DEFAULT_MODEL_VERSION);
  const pol = evaluateDecisionPolicy(validation, feat, pred, session1, hardware, {
    impactThreshold: settings.impactThreshold,
    normalThreshold: settings.normalThreshold,
  });

  session1.latestClassification =
    pred.predictedClass === 'INVALID_INPUT' ? 'UNCLASSIFIED' : pred.predictedClass;
  session1.latestScore = pred.score;
  session1.currentDecision = pol.decision;

  const aiModels: AiModelVersion[] = [
    {
      version: DEFAULT_MODEL_VERSION,
      featureVersion: FEATURE_EXTRACTION_VERSION,
      algorithm: 'RandomForestClassifier',
      status: 'DEMONSTRATION_ONLY',
      calibrationStatus: 'UNCALIBRATED_ESTIMATE',
      trainedAt: tMinus12m,
      datasetVersion: 'd2-synth-seed-v0.1',
      splitStrategy: 'SESSION_GROUPED_STRATIFIED',
      targetSequencesPerClass: 30,
      collectedSequences: {
        NORMAL_HANDLING: 12,
        IMPACT: 10,
        REPEATED_ROUGH_HANDLING: 9,
      },
      confusionMatrix: [
        [11, 1, 0],
        [0, 9, 1],
        [0, 1, 8],
      ],
      achievedDetectionRate: 0.895,
      achievedFalseInspectionRate: 0.083,
      achievedOutOfRangeRate: 0.032,
      meanDecisionLatencyMs: 145,
      proposedTargets: {
        minDetectionRate: 0.95,
        maxFalseInspectionRate: 0.05,
        maxLatencySec: 3.0,
      },
    },
  ];

  return {
    settings,
    currentUser: users[0],
    users,
    components,
    bleDevices,
    sessions: [session1],
    activeComponentId: 'comp-001',
    activeSessionId: session1.id,
    events: [seedEvent],
    features: [feat],
    predictions: [pred],
    policyEvaluations: [pol],
    records: [
      {
        recordId: 'REC-2026-0001',
        componentId: 'comp-001',
        componentCode: 'D2-AVN-001',
        bleSensorIdentity: 'C4:7C:8D:6A:11:01',
        sessionId: session1.id,
        eventId: seedEvent.id,
        eventTimestamp: seedEvent.eventTimestamp,
        handlingClassification: pred.predictedClass,
        classificationScore: pred.score,
        aiModelVersion: DEFAULT_MODEL_VERSION,
        decision: pol.decision,
        decisionReason: pol.reason,
        eventDataQuality: validation.qualityBadge,
        trayCommand: null,
        commandId: null,
        controllerAck: 'NONE',
        physicalSwitchConfirmation: 'SW1: OPEN=false · SW2: CLOSED=true',
        releaseGateState: 'CLOSED_SWITCH_CONFIRMED',
        eStopState: 'CLEAR',
        visualInspectionIds: [],
        visualReviewFindings: 'Pending visual inspection',
        operatorNotes: 'Baseline synthetic handling verification on session start.',
        operatorIdentity: `${users[0].displayName} (${users[0].badgeId})`,
        createdAt: seedEvent.receivedAt,
        dataSource: 'DEMO',
      },
    ],
    visualInspections: [],
    commands: [],
    serialLogs: [
      {
        id: 'ser-init-1',
        timestamp: nowIso,
        direction: 'RX',
        category: 'HEARTBEAT',
        payload: { cat: 'HEARTBEAT', uptime_ms: 42100, sw1: 0, sw2: 1, estop: 0 },
        isSimulated: true,
      },
    ],
    timeline: [
      {
        id: 'tl-init-4',
        timestamp: nowIso,
        componentId: 'comp-001',
        sessionId: session1.id,
        category: 'POLICY_DECISION_CREATED',
        title: `Policy decision: ${pol.decision}`,
        detail: pol.reason,
        severity: 'SUCCESS',
        dataSource: 'DEMO',
      },
      {
        id: 'tl-init-3',
        timestamp: nowIso,
        componentId: 'comp-001',
        sessionId: session1.id,
        category: 'AI_CLASSIFICATION_COMPLETED',
        title: `Classifier output: ${pred.predictedClass} (${pred.score.toFixed(2)})`,
        detail: pred.explanation,
        severity: 'INFO',
        dataSource: 'DEMO',
      },
      {
        id: 'tl-init-2',
        timestamp: seedEvent.receivedAt,
        componentId: 'comp-001',
        sessionId: session1.id,
        category: 'RAW_EVENT_COMPLETED',
        title: 'Synthetic 2.0s / 800-sample event window acquired',
        detail: `Sensor C4:7C:8D:6A:11:01 via GAO d2-gao217030-01 (RSSI -58 dBm)`,
        severity: 'INFO',
        dataSource: 'DEMO',
      },
      {
        id: 'tl-init-1',
        timestamp: tMinus3m,
        componentId: 'comp-001',
        sessionId: session1.id,
        category: 'NEW_SESSION_STARTED',
        title: `Handling session ${session1.id} initialized`,
        detail: `Assigned to ${components[0].componentCode} by ${users[0].displayName}`,
        severity: 'INFO',
        dataSource: 'DEMO',
      },
    ],
    auditLogs: [
      {
        id: 'aud-init-1',
        timestamp: tMinus3m,
        actor: users[0].displayName,
        role: users[0].role,
        action: 'SESSION_CREATED',
        entityType: 'HandlingSession',
        entityId: session1.id,
        detail: `Initialized DEMO handling session for ${components[0].componentCode}.`,
      },
    ],
    hardware,
    aiModels,
    activeModelVersion: DEFAULT_MODEL_VERSION,
    simulator: {
      running: false,
      paused: false,
      selectedScenario: 'NORMAL_CARRYING',
      tickCount: 1,
      lastScenarioRunAt: nowIso,
      lastExpectedSummary:
        'Baseline NORMAL_CARRYING synthetic event processed through unified D2 pipeline.',
    },
  };
}
