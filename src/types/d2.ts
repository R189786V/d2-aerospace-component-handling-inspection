export type OperatingMode = 'DEMO' | 'LIVE';
export type DataSource = 'DEMO' | 'LIVE' | 'REPLAY';
export type UserRole = 'OPERATOR' | 'ADMIN';

export type HandlingClass =
  | 'NORMAL_HANDLING'
  | 'IMPACT'
  | 'REPEATED_ROUGH_HANDLING';

export type InspectionDecision =
  | 'ELIGIBLE'
  | 'INSPECTION_REQUIRED'
  | 'REVIEW_REQUIRED';

export type SimulatorScenarioId =
  | 'NORMAL_CARRYING'
  | 'CONTROLLED_ROTATION'
  | 'PADDED_IMPACT'
  | 'REPEATED_ROUGH_HANDLING'
  | 'INCOMPLETE_EVENT_HISTORY'
  | 'CLIPPED_SENSOR_DATA'
  | 'UNKNOWN_COMPONENT_IDENTITY'
  | 'GATEWAY_OFFLINE'
  | 'MQTT_CONNECTION_LOST'
  | 'ARDUINO_USB_DISCONNECTED'
  | 'MISSING_SWITCH_FEEDBACK'
  | 'ESTOP_ACTIVATED'
  | 'CONTROLLER_HEARTBEAT_TIMEOUT';

export type CommandType = 'OPEN_INSPECTION_TRAY' | 'SET_RELEASE_GATE';
export type CommandLifecycleStatus =
  | 'CREATED'
  | 'SENT'
  | 'ACK'
  | 'NACK'
  | 'SW_CONFIRMED'
  | 'DONE'
  | 'FAILED'
  | 'TIMEOUT'
  | 'REJECTED';

export type SerialMessageCategory =
  | 'HEARTBEAT'
  | 'CMD'
  | 'ACK'
  | 'NACK'
  | 'STATE'
  | 'DONE'
  | 'FAULT';

export type VisualReviewStatus =
  | 'PENDING'
  | 'OBSERVED_NO_VISIBLE_ANOMALY'
  | 'ANOMALY_NOTED'
  | 'REQUIRES_FOLLOWUP';

export interface OperatorUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  badgeId: string;
}

export interface BleDevice {
  id: string;
  sensorMac: string;
  label: string;
  model: 'KKMCN S5 / KSensor';
  assignedComponentId: string | null;
  lastAdvertisementAt: string | null;
  lastRawEventAt: string | null;
  lastRssi: number | null;
  verifiedSampleRateHz: number | null;
  capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY' | 'DEMO_RAW_400HZ_STREAM';
  clippingFlag: boolean;
}

export interface AerospaceComponent {
  id: string;
  componentCode: string;
  name: string;
  serialNumber: string;
  category: string;
  bleDeviceId: string | null;
  bleSensorMac: string | null;
  registrationDate: string;
  status: 'ACTIVE_MONITORING' | 'HOLD_INSPECTION' | 'HOLD_REVIEW' | 'IDLE';
  currentDecision: InspectionDecision;
  lastHandlingEventAt: string | null;
  notes: string;
}

export interface HandlingSession {
  id: string;
  componentId: string;
  operatorId: string;
  startedAt: string;
  endedAt: string | null;
  status: 'ACTIVE' | 'CLOSED_RESET' | 'HOLD';
  inspectionLatch: boolean;
  latchReason: string | null;
  trayAutoRequested: boolean;
  currentDecision: InspectionDecision;
  latestClassification: HandlingClass | 'UNCLASSIFIED';
  latestScore: number | null;
  resetNotes: string | null;
  resetByOperator: string | null;
  resetAt: string | null;
}

export interface AccelerationSample {
  seq: number;
  tSec: number; // -0.5 to +1.5
  x: number;
  y: number;
  z: number;
}

export interface RawSensorEvent {
  id: string;
  sessionId: string | null;
  componentId: string | null;
  sensorMac: string;
  gatewayId: string;
  rssi: number | null;
  receivedAt: string;
  eventTimestamp: string;
  dataSource: DataSource;
  captureKind: 'RAW_EVENT_WINDOW' | 'BLE_ADVERTISEMENT_ONLY';
  sampleRateHz: number | null;
  expectedSamplesPerAxis: number;
  actualSamplesPerAxis: number;
  preTriggerSec: number;
  postTriggerSec: number;
  eventDurationSec: number;
  hasPreTriggerHistory: boolean;
  isCompleteWindow: boolean;
  clippingDetected: boolean;
  sequenceStart: number;
  sequenceEnd: number;
  sequenceValid: boolean;
  duplicateSequence: boolean;
  staleData: boolean;
  identityValid: boolean;
  validationIssues: string[];
  rawGatewayPayload: Record<string, unknown>;
  samples: AccelerationSample[];
}

export interface ExtractedFeatures {
  id: string;
  eventId: string;
  featureVersion: string;
  peakDynamicAccelG: number;
  rmsAccelG: number;
  jerkEstimateGPerS: number;
  pulseDurationMs: number;
  peakCount: number;
  orientationChangeDeg: number;
  outOfRange: boolean;
  outOfRangeReasons: string[];
  computedAt: string;
}

export interface AiPrediction {
  id: string;
  eventId: string;
  featureId: string;
  modelVersion: string;
  predictedClass: HandlingClass | 'INVALID_INPUT';
  score: number; // uncalibrated estimate [0..1]
  isCalibrated: boolean;
  isDemonstrationOnly: boolean;
  classProbabilities: Record<HandlingClass, number>;
  treeVotes: number;
  totalTrees: number;
  explanation: string;
  analyzedAt: string;
}

export interface PolicyEvaluation {
  id: string;
  sessionId: string | null;
  eventId: string;
  predictionId: string;
  decision: InspectionDecision;
  ruleTriggered: 'RULE_A_DATA_IDENTITY' | 'RULE_E_LATCH_HELD' | 'RULE_B_IMPACT_ROUGH' | 'RULE_C_UNCERTAIN_OOR' | 'RULE_D_ELIGIBLE';
  reason: string;
  recommendedAction: string;
  latchActive: boolean;
  autoTrayRequestTriggered: boolean;
  evaluatedAt: string;
}

export interface VisualInspection {
  id: string;
  componentId: string;
  sessionId: string;
  inspectionRecordId: string | null;
  captureSource: 'WEBCAM' | 'UPLOAD';
  imageDataUrl: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  capturedAt: string;
  operatorId: string;
  operatorName: string;
  geminiObservations: string | null;
  geminiStatus: 'NOT_RUN' | 'COMPLETED' | 'UNAVAILABLE' | 'FAILED';
  geminiModel: string | null;
  manualNotes: string;
  reviewStatus: VisualReviewStatus;
}

export interface ControllerCommand {
  commandId: string;
  sessionId: string | null;
  componentId: string | null;
  commandType: CommandType;
  targetState: 'OPEN' | 'CLOSED';
  status: CommandLifecycleStatus;
  createdAt: string;
  sentAt: string | null;
  ackAt: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  reason: string;
  errorMessage: string | null;
  isSimulated: boolean;
  requestedBy: string;
}

export interface SerialLogEntry {
  id: string;
  timestamp: string;
  direction: 'TX' | 'RX' | 'SYSTEM';
  category: SerialMessageCategory;
  payload: Record<string, unknown>;
  isSimulated: boolean;
}

export interface InspectionRecord {
  recordId: string;
  componentId: string;
  componentCode: string;
  bleSensorIdentity: string;
  sessionId: string;
  eventId: string;
  eventTimestamp: string;
  handlingClassification: HandlingClass | 'INVALID_INPUT';
  classificationScore: number;
  aiModelVersion: string;
  decision: InspectionDecision;
  decisionReason: string;
  eventDataQuality: 'VALID_COMPLETE' | 'INCOMPLETE_WINDOW' | 'CLIPPED' | 'STALE_OR_DUPLICATE' | 'UNKNOWN_IDENTITY' | 'ADVERTISEMENT_ONLY';
  trayCommand: string | null;
  commandId: string | null;
  controllerAck: string;
  physicalSwitchConfirmation: string;
  releaseGateState: 'CLOSED_SWITCH_CONFIRMED' | 'UNCONFIRMED_TRANSITION' | 'INHIBITED_FAIL_CLOSED';
  eStopState: 'CLEAR' | 'ACTIVE_HARDWIRED_STOP';
  visualInspectionIds: string[];
  visualReviewFindings: string;
  operatorNotes: string;
  operatorIdentity: string;
  createdAt: string;
  dataSource: DataSource;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  componentId: string | null;
  sessionId: string | null;
  category:
    | 'COMPONENT_IDENTIFIED'
    | 'ADVERTISEMENT_RECEIVED'
    | 'RAW_EVENT_STARTED'
    | 'RAW_EVENT_COMPLETED'
    | 'AI_CLASSIFICATION_COMPLETED'
    | 'POLICY_DECISION_CREATED'
    | 'TRAY_COMMAND_SENT'
    | 'CONTROLLER_ACK_RECEIVED'
    | 'TRAY_OPEN_SWITCH_CONFIRMED'
    | 'OPERATOR_INSPECTION_COMPLETED'
    | 'NEW_SESSION_STARTED'
    | 'FAULT_OR_INTERLOCK';
  title: string;
  detail: string;
  severity: 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
  dataSource: DataSource;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  previousValue?: string;
  newValue?: string;
}

export interface HardwareState {
  dataSource: DataSource;
  gateway: {
    id: 'd2-gao217030-01';
    connected: boolean;
    mqttConnected: boolean;
    lastAdvertisementAt: string | null;
    lastMessageAt: string | null;
    rssi: number | null;
  };
  mqttBroker: {
    host: string;
    port: number;
    connected: boolean;
    authenticated: boolean;
    anonymousDisabled: boolean;
    publishedCount: number;
    receivedCount: number;
    lastReceivedTopic: string | null;
    lastReceivedAt: string | null;
    subscriptions: string[];
  };
  arduino: {
    connected: boolean;
    comPort: string;
    baudRate: number;
    firmwareVersion: string;
    lastHeartbeatAt: string | null;
    heartbeatAgeSec: number;
    heartbeatTimeoutLatched: boolean;
    lastResponseAt: string | null;
    lastMessage: string | null;
    faultState: string | null;
    pinMapping: Array<{ pin: string; role: string }>;
  };
  trayServo: {
    pin: 'D9';
    state: 'IDLE_HOME' | 'MOVING_TO_OPEN' | 'OPEN_COMMANDED' | 'FAULT';
    currentCommandId: string | null;
    lastCommandId: string | null;
    ackState: 'NONE' | 'ACK_RECEIVED' | 'NACK_RECEIVED';
    timeoutOrFault: string | null;
  };
  releaseGateServo: {
    pin: 'D10';
    state: 'CLOSED' | 'RELEASE_REQUESTED_UNCONFIRMED' | 'FAULT';
    currentCommandId: string | null;
    lastCommandId: string | null;
    ackState: 'NONE' | 'ACK_RECEIVED' | 'NACK_RECEIVED';
    releaseInhibited: boolean;
    inhibitReason: string | null;
  };
  switches: {
    sw1TrayOpenConfirmed: boolean; // Pin D2
    sw2GateClosedConfirmed: boolean; // Pin D3
  };
  eStop: {
    pin: 'D5';
    active: boolean;
    faultText: string | null;
    hardwiredNotice: 'Hardwired NC relay-coil circuit removes MG996R servo power. Physical release required.';
  };
}

export interface AiModelVersion {
  version: string;
  featureVersion: string;
  algorithm: 'RandomForestClassifier';
  status: 'DEMONSTRATION_ONLY' | 'UNTRAINED' | 'VALIDATED';
  calibrationStatus: 'UNCALIBRATED_ESTIMATE';
  trainedAt: string;
  datasetVersion: string;
  splitStrategy: 'SESSION_GROUPED_STRATIFIED';
  targetSequencesPerClass: number;
  collectedSequences: Record<HandlingClass, number>;
  confusionMatrix: number[][]; // rows actual [NORMAL, IMPACT, ROUGH], cols predicted
  achievedDetectionRate: number;
  achievedFalseInspectionRate: number;
  achievedOutOfRangeRate: number;
  meanDecisionLatencyMs: number;
  proposedTargets: {
    minDetectionRate: number; // 0.95
    maxFalseInspectionRate: number; // 0.05
    maxLatencySec: number; // 3.0
  };
}

export interface AppSettings {
  stationName: string;
  operatingMode: OperatingMode;
  dateTimeFormat: 'ISO_24H' | 'LOCAL_SHORT';
  retentionDays: number;
  mqttHost: string;
  mqttPort: number;
  mqttUsername: string;
  mqttPasswordSet: boolean;
  mqttTopicAdvertisement: string;
  mqttTopicActionResponse: string;
  mqttTopicBeaconCommand: string;
  serialComPort: string;
  serialBaudRate: number;
  heartbeatIntervalSec: number;
  heartbeatTimeoutSec: number;
  impactThreshold: number;
  normalThreshold: number;
  geminiVisualEnabled: boolean;
  cameraImageRetentionDays: number;
  manualReviewFallback: boolean;
}

export interface SimulatorStatus {
  running: boolean;
  paused: boolean;
  selectedScenario: SimulatorScenarioId;
  tickCount: number;
  lastScenarioRunAt: string | null;
  lastExpectedSummary: string | null;
}

export interface D2SystemState {
  settings: AppSettings;
  currentUser: OperatorUser;
  users: OperatorUser[];
  components: AerospaceComponent[];
  bleDevices: BleDevice[];
  sessions: HandlingSession[];
  activeComponentId: string;
  activeSessionId: string;
  events: RawSensorEvent[];
  features: ExtractedFeatures[];
  predictions: AiPrediction[];
  policyEvaluations: PolicyEvaluation[];
  records: InspectionRecord[];
  visualInspections: VisualInspection[];
  commands: ControllerCommand[];
  serialLogs: SerialLogEntry[];
  timeline: TimelineEvent[];
  auditLogs: AuditLogEntry[];
  hardware: HardwareState;
  aiModels: AiModelVersion[];
  activeModelVersion: string;
  simulator: SimulatorStatus;
}
