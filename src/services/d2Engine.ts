import {
  AerospaceComponent,
  AppSettings,
  BleDevice,
  CommandType,
  ControllerCommand,
  D2SystemState,
  DataSource,
  HandlingClass,
  HandlingSession,
  HardwareState,
  InspectionRecord,
  RawSensorEvent,
  SimulatorScenarioId,
  UserRole,
  VisualInspection,
  VisualReviewStatus,
} from '../types/d2';
import {
  classifyHandling,
  evaluateControllerSafetyGate,
  evaluateDecisionPolicy,
  extractFeatures,
  FEATURE_EXTRACTION_VERSION,
  validateAndAssociateEvent,
} from './d2Pipeline';
import {
  clearPersistedState,
  loadPersistedState,
  savePersistedState,
} from './d2Persistence';
import { createInitialSeedState } from './d2Seed';
import { generateSyntheticWindow, SIMULATOR_SCENARIOS } from './d2Simulator';

type StateListener = (state: D2SystemState) => void;

class D2DemoEngine {
  private state: D2SystemState = createInitialSeedState();
  private listeners = new Set<StateListener>();
  private initialized = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private seqCounter = 2000;

  async init(): Promise<D2SystemState> {
    if (this.initialized) return this.state;
    const saved = await loadPersistedState();
    if (saved) {
      this.state = saved;
    } else {
      await savePersistedState(this.state);
    }
    this.initialized = true;
    this.startHeartbeatLoop();
    this.emit();
    return this.state;
  }

  getState(): D2SystemState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    void savePersistedState(this.state);
    for (const fn of this.listeners) {
      fn(this.state);
    }
  }

  private startHeartbeatLoop(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      const { hardware, settings } = this.state;
      if (settings.operatingMode !== 'DEMO') return;
      if (!hardware.arduino.connected) return;

      const lastHbMs = hardware.arduino.lastHeartbeatAt
        ? Date.parse(hardware.arduino.lastHeartbeatAt)
        : 0;
      const ageSec = Number(((Date.now() - lastHbMs) / 1000).toFixed(1));

      // When simulator is paused on CONTROLLER_HEARTBEAT_TIMEOUT, let age climb past 5.0s
      if (
        this.state.simulator.selectedScenario === 'CONTROLLER_HEARTBEAT_TIMEOUT' &&
        this.state.simulator.tickCount > 0 &&
        hardware.arduino.heartbeatTimeoutLatched
      ) {
        if (Math.abs(hardware.arduino.heartbeatAgeSec - ageSec) >= 0.5) {
          this.state = {
            ...this.state,
            hardware: {
              ...hardware,
              arduino: {
                ...hardware.arduino,
                heartbeatAgeSec: Math.max(ageSec, 5.5),
              },
            },
          };
          this.emit();
        }
        return;
      }

      // Normal 1s simulated controller heartbeat if not timed out
      if (!hardware.arduino.heartbeatTimeoutLatched && ageSec >= settings.heartbeatIntervalSec) {
        const nowIso = new Date().toISOString();
        this.state = {
          ...this.state,
          hardware: {
            ...hardware.arduino,
            ...hardware,
            arduino: {
              ...hardware.arduino,
              lastHeartbeatAt: nowIso,
              heartbeatAgeSec: 0.1,
            },
          },
        };
      }
    }, 1000);
  }

  private appendAudit(
    action: string,
    entityType: string,
    entityId: string,
    detail: string,
    previousValue?: string,
    newValue?: string
  ) {
    const user = this.state.currentUser;
    this.state.auditLogs = [
      {
        id: `aud-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        timestamp: new Date().toISOString(),
        actor: user.displayName,
        role: user.role,
        action,
        entityType,
        entityId,
        detail,
        previousValue,
        newValue,
      },
      ...this.state.auditLogs,
    ].slice(0, 250);
  }

  private appendTimeline(
    category: D2SystemState['timeline'][number]['category'],
    title: string,
    detail: string,
    severity: D2SystemState['timeline'][number]['severity'],
    componentId: string | null = this.state.activeComponentId,
    sessionId: string | null = this.state.activeSessionId
  ) {
    this.state.timeline = [
      {
        id: `tl-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        timestamp: new Date().toISOString(),
        componentId,
        sessionId,
        category,
        title,
        detail,
        severity,
        dataSource: (this.state.settings.operatingMode === 'DEMO'
          ? 'DEMO'
          : 'LIVE') as DataSource,
      },
      ...this.state.timeline,
    ].slice(0, 200);
  }

  switchUserRole(role: UserRole): void {
    const found = this.state.users.find((u) => u.role === role);
    if (!found) return;
    this.state = { ...this.state, currentUser: found };
    this.appendAudit(
      'USER_SWITCHED',
      'OperatorUser',
      found.id,
      `Active operator profile switched to ${found.displayName} (${found.role}).`
    );
    this.emit();
  }

  setActiveComponent(componentId: string): void {
    const comp = this.state.components.find((c) => c.id === componentId);
    if (!comp) throw new Error('Component not found');
    let session = this.state.sessions.find(
      (s) => s.componentId === componentId && s.status !== 'CLOSED_RESET'
    );
    if (!session) {
      session = this.createSessionForComponent(componentId, false);
    }
    this.state = {
      ...this.state,
      activeComponentId: componentId,
      activeSessionId: session.id,
    };
    this.emit();
  }

  registerComponent(input: {
    componentCode: string;
    name: string;
    serialNumber: string;
    category: string;
    bleSensorMac: string;
    notes: string;
  }): AerospaceComponent {
    const code = input.componentCode.trim().toUpperCase();
    const mac = input.bleSensorMac.trim().toUpperCase();
    if (!code || !input.name.trim() || !input.serialNumber.trim()) {
      throw new Error('Component ID, Name, and Serial Number are required.');
    }
    if (
      this.state.components.some(
        (c) => c.componentCode.toUpperCase() === code
      )
    ) {
      throw new Error(`Duplicate Component ID "${code}" is not permitted.`);
    }
    if (mac) {
      const assignedOther = this.state.components.find(
        (c) => c.bleSensorMac?.toUpperCase() === mac
      );
      if (assignedOther) {
        throw new Error(
          `BLE sensor ${mac} is already assigned to ${assignedOther.componentCode}. Unassign first to prevent duplicate mapping.`
        );
      }
    }

    let bleDevice = this.state.bleDevices.find(
      (d) => d.sensorMac.toUpperCase() === mac
    );
    const compId = `comp-${Date.now()}`;
    const nowIso = new Date().toISOString();

    if (mac && !bleDevice) {
      bleDevice = {
        id: `ble-${Date.now()}`,
        sensorMac: mac,
        label: `KKMCN-S5-${mac.slice(-5).replace(':', '')}`,
        model: 'KKMCN S5 / KSensor',
        assignedComponentId: compId,
        lastAdvertisementAt: null,
        lastRawEventAt: null,
        lastRssi: null,
        verifiedSampleRateHz: null,
        capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY',
        clippingFlag: false,
      };
      this.state.bleDevices = [...this.state.bleDevices, bleDevice];
    } else if (bleDevice) {
      bleDevice = { ...bleDevice, assignedComponentId: compId };
      this.state.bleDevices = this.state.bleDevices.map((d) =>
        d.id === bleDevice!.id ? bleDevice! : d
      );
    }

    const newComp: AerospaceComponent = {
      id: compId,
      componentCode: code,
      name: input.name.trim(),
      serialNumber: input.serialNumber.trim(),
      category: input.category.trim() || 'Aerospace Subassembly',
      bleDeviceId: bleDevice?.id ?? null,
      bleSensorMac: mac || null,
      registrationDate: nowIso,
      status: 'IDLE',
      currentDecision: 'REVIEW_REQUIRED',
      lastHandlingEventAt: null,
      notes: input.notes.trim(),
    };

    this.state.components = [newComp, ...this.state.components];
    this.appendAudit(
      'COMPONENT_REGISTERED',
      'Component',
      newComp.id,
      `Registered ${newComp.componentCode} (${newComp.name}) with sensor ${mac || 'UNASSIGNED'}.`
    );
    this.appendTimeline(
      'COMPONENT_IDENTIFIED',
      `Registered ${newComp.componentCode}`,
      `Assigned BLE sensor ${mac || 'none'}`,
      'INFO',
      newComp.id,
      null
    );
    this.emit();
    return newComp;
  }

  updateComponent(
    id: string,
    updates: {
      name: string;
      serialNumber: string;
      category: string;
      bleSensorMac: string;
      notes: string;
    }
  ): AerospaceComponent {
    const existing = this.state.components.find((c) => c.id === id);
    if (!existing) throw new Error('Component not found');

    const mac = updates.bleSensorMac.trim().toUpperCase();
    if (mac) {
      const conflict = this.state.components.find(
        (c) => c.id !== id && c.bleSensorMac?.toUpperCase() === mac
      );
      if (conflict) {
        throw new Error(
          `BLE sensor ${mac} is already assigned to ${conflict.componentCode}.`
        );
      }
    }

    // Clear old sensor assignment
    let updatedDevices: BleDevice[] = this.state.bleDevices.map((d) =>
      d.assignedComponentId === id ? { ...d, assignedComponentId: null } : d
    );

    let newDeviceId: string | null = null;
    if (mac) {
      const existingDev = updatedDevices.find(
        (d) => d.sensorMac.toUpperCase() === mac
      );
      if (existingDev) {
        newDeviceId = existingDev.id;
        updatedDevices = updatedDevices.map((d) =>
          d.id === existingDev.id ? { ...d, assignedComponentId: id } : d
        );
      } else {
        newDeviceId = `ble-${Date.now()}`;
        updatedDevices.push({
          id: newDeviceId,
          sensorMac: mac,
          label: `KKMCN-S5-${mac.slice(-5).replace(':', '')}`,
          model: 'KKMCN S5 / KSensor',
          assignedComponentId: id,
          lastAdvertisementAt: null,
          lastRawEventAt: null,
          lastRssi: null,
          verifiedSampleRateHz: null,
          capabilityStatus: 'UNVERIFIED_ADVERTISEMENT_ONLY',
          clippingFlag: false,
        });
      }
    }

    const updated: AerospaceComponent = {
      ...existing,
      name: updates.name.trim(),
      serialNumber: updates.serialNumber.trim(),
      category: updates.category.trim(),
      bleDeviceId: newDeviceId,
      bleSensorMac: mac || null,
      notes: updates.notes.trim(),
    };

    this.state.bleDevices = updatedDevices;
    this.state.components = this.state.components.map((c) =>
      c.id === id ? updated : c
    );
    this.appendAudit(
      'COMPONENT_UPDATED',
      'Component',
      id,
      `Updated ${updated.componentCode} details and BLE sensor (${mac || 'UNASSIGNED'}).`
    );
    this.emit();
    return updated;
  }

  createSessionForComponent(
    componentId: string,
    emitNow = true
  ): HandlingSession {
    const comp = this.state.components.find((c) => c.id === componentId);
    if (!comp) throw new Error('Component not found');

    // Close any open session without overwriting records
    const nowIso = new Date().toISOString();
    this.state.sessions = this.state.sessions.map((s) =>
      s.componentId === componentId && s.status !== 'CLOSED_RESET'
        ? { ...s, status: 'CLOSED_RESET', endedAt: nowIso }
        : s
    );

    const newSession: HandlingSession = {
      id: `SESS-${new Date().getFullYear()}-${String(this.state.sessions.length + 1).padStart(3, '0')}`,
      componentId,
      operatorId: this.state.currentUser.id,
      startedAt: nowIso,
      endedAt: null,
      status: 'ACTIVE',
      inspectionLatch: false,
      latchReason: null,
      trayAutoRequested: false,
      currentDecision: 'REVIEW_REQUIRED',
      latestClassification: 'UNCLASSIFIED',
      latestScore: null,
      resetNotes: null,
      resetByOperator: null,
      resetAt: null,
    };

    this.state.sessions = [newSession, ...this.state.sessions];
    this.state.activeComponentId = componentId;
    this.state.activeSessionId = newSession.id;
    this.state.components = this.state.components.map((c) =>
      c.id === componentId
        ? { ...c, status: 'ACTIVE_MONITORING', currentDecision: 'REVIEW_REQUIRED' }
        : c
    );
    this.appendTimeline(
      'NEW_SESSION_STARTED',
      `Session ${newSession.id} started`,
      `New handling session opened for ${comp.componentCode} by ${this.state.currentUser.displayName}.`,
      'INFO',
      componentId,
      newSession.id
    );
    this.appendAudit(
      'SESSION_CREATED',
      'HandlingSession',
      newSession.id,
      `Started new session for ${comp.componentCode}. Previous history preserved.`
    );
    if (emitNow) this.emit();
    return newSession;
  }

  performManualReset(sessionId: string, resetNotes: string): HandlingSession {
    if (!resetNotes.trim()) {
      throw new Error(
        'Operator review notes are required before clearing an inspection latch and resetting the session.'
      );
    }
    if (this.state.hardware.eStop.active) {
      throw new Error(
        'Cannot complete station reset while hardwired E-STOP is active. Physically release E-STOP first.'
      );
    }

    const target = this.state.sessions.find((s) => s.id === sessionId);
    if (!target) throw new Error('Handling session not found');

    const nowIso = new Date().toISOString();
    this.state.sessions = this.state.sessions.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            status: 'CLOSED_RESET',
            endedAt: nowIso,
            resetNotes: resetNotes.trim(),
            resetByOperator: this.state.currentUser.displayName,
            resetAt: nowIso,
          }
        : s
    );

    // Clear controller communication latch & tray/gate state for fresh session (never bypasses E-stop)
    this.state.hardware = {
      ...this.state.hardware,
      arduino: {
        ...this.state.hardware.arduino,
        heartbeatTimeoutLatched: false,
        faultState: null,
        lastHeartbeatAt: nowIso,
        heartbeatAgeSec: 0.1,
      },
      trayServo: {
        ...this.state.hardware.trayServo,
        state: 'IDLE_HOME',
        currentCommandId: null,
        timeoutOrFault: null,
      },
      releaseGateServo: {
        ...this.state.hardware.releaseGateServo,
        state: 'CLOSED',
        currentCommandId: null,
        releaseInhibited: false,
        inhibitReason: null,
      },
      switches: {
        sw1TrayOpenConfirmed: false,
        sw2GateClosedConfirmed: true,
      },
    };

    this.appendTimeline(
      'OPERATOR_INSPECTION_COMPLETED',
      `Session ${sessionId} reviewed & reset`,
      `Reviewed by ${this.state.currentUser.displayName}: ${resetNotes.trim()}`,
      'SUCCESS',
      target.componentId,
      sessionId
    );
    this.appendAudit(
      'MANUAL_RESET_WORKFLOW',
      'HandlingSession',
      sessionId,
      `Latch cleared and session closed by ${this.state.currentUser.displayName}. Notes: ${resetNotes.trim()}`
    );

    return this.createSessionForComponent(target.componentId, true);
  }

  /**
   * Unified D2 Event Processing Pipeline (used by both DEMO Simulator and LIVE/Replay events).
   */
  ingestNormalizedEvent(
    event: RawSensorEvent,
    options?: { simulateMissingSwitchFeedback?: boolean }
  ): InspectionRecord {
    const validation = validateAndAssociateEvent(
      event,
      this.state.components,
      this.state.bleDevices,
      this.state.hardware,
      this.state.events
    );

    const matchedCompId = validation.componentId;
    const activeSess =
      (matchedCompId &&
        this.state.sessions.find(
          (s) => s.componentId === matchedCompId && s.status !== 'CLOSED_RESET'
        )) ||
      this.state.sessions.find((s) => s.id === this.state.activeSessionId) ||
      null;

    const annotatedEvent: RawSensorEvent = {
      ...event,
      componentId: matchedCompId,
      sessionId: matchedCompId ? (activeSess?.id ?? null) : null,
      identityValid: validation.identityValid,
      clippingDetected: validation.clippingDetected,
      staleData: validation.staleData,
      duplicateSequence: validation.duplicateSequence,
      hasPreTriggerHistory: validation.hasPreTriggerHistory,
      isCompleteWindow: validation.isCompleteWindow,
      validationIssues: validation.issues,
    };

    const features = extractFeatures(annotatedEvent);
    const prediction = classifyHandling(
      annotatedEvent,
      validation,
      features,
      this.state.activeModelVersion
    );
    const policy = evaluateDecisionPolicy(
      validation,
      features,
      prediction,
      matchedCompId ? activeSess : null,
      this.state.hardware,
      {
        impactThreshold: this.state.settings.impactThreshold,
        normalThreshold: this.state.settings.normalThreshold,
      }
    );

    // Update BLE device telemetry
    this.state.bleDevices = this.state.bleDevices.map((d) =>
      d.sensorMac.toUpperCase() === annotatedEvent.sensorMac.toUpperCase()
        ? {
            ...d,
            lastAdvertisementAt: annotatedEvent.receivedAt,
            lastRawEventAt:
              annotatedEvent.captureKind === 'RAW_EVENT_WINDOW'
                ? annotatedEvent.receivedAt
                : d.lastRawEventAt,
            lastRssi: annotatedEvent.rssi,
            verifiedSampleRateHz:
              annotatedEvent.captureKind === 'RAW_EVENT_WINDOW' &&
              annotatedEvent.isCompleteWindow
                ? 400
                : null,
            capabilityStatus:
              annotatedEvent.captureKind === 'RAW_EVENT_WINDOW' &&
              annotatedEvent.isCompleteWindow
                ? 'DEMO_RAW_400HZ_STREAM'
                : 'UNVERIFIED_ADVERTISEMENT_ONLY',
            clippingFlag: validation.clippingDetected,
          }
        : d
    );

    // Update Gateway & MQTT counters
    this.state.hardware = {
      ...this.state.hardware,
      gateway: {
        ...this.state.hardware.gateway,
        lastAdvertisementAt: this.state.hardware.gateway.connected
          ? annotatedEvent.receivedAt
          : this.state.hardware.gateway.lastAdvertisementAt,
        lastMessageAt: this.state.hardware.gateway.connected
          ? annotatedEvent.receivedAt
          : this.state.hardware.gateway.lastMessageAt,
        rssi: annotatedEvent.rssi,
      },
      mqttBroker: {
        ...this.state.hardware.mqttBroker,
        receivedCount: this.state.hardware.mqttBroker.connected
          ? this.state.hardware.mqttBroker.receivedCount + 1
          : this.state.hardware.mqttBroker.receivedCount,
        lastReceivedTopic: this.state.settings.mqttTopicAdvertisement,
        lastReceivedAt: this.state.hardware.mqttBroker.connected
          ? annotatedEvent.receivedAt
          : this.state.hardware.mqttBroker.lastReceivedAt,
      },
    };

    // Update session & component status
    if (matchedCompId && activeSess) {
      const nextLatch = activeSess.inspectionLatch || policy.latchActive;
      const nextDecision = nextLatch ? 'INSPECTION_REQUIRED' : policy.decision;
      this.state.sessions = this.state.sessions.map((s) =>
        s.id === activeSess.id
          ? {
              ...s,
              inspectionLatch: nextLatch,
              latchReason: nextLatch
                ? s.latchReason ?? policy.reason
                : null,
              trayAutoRequested:
                s.trayAutoRequested || policy.autoTrayRequestTriggered,
              currentDecision: nextDecision,
              latestClassification:
                prediction.predictedClass === 'INVALID_INPUT'
                  ? 'UNCLASSIFIED'
                  : prediction.predictedClass,
              latestScore: prediction.score,
              status: nextLatch ? 'HOLD' : 'ACTIVE',
            }
          : s
      );

      this.state.components = this.state.components.map((c) =>
        c.id === matchedCompId
          ? {
              ...c,
              currentDecision: nextDecision,
              lastHandlingEventAt: annotatedEvent.eventTimestamp,
              status:
                nextDecision === 'INSPECTION_REQUIRED'
                  ? 'HOLD_INSPECTION'
                  : nextDecision === 'REVIEW_REQUIRED'
                  ? 'HOLD_REVIEW'
                  : 'ACTIVE_MONITORING',
            }
          : c
      );
    }

    // Timeline entries
    this.appendTimeline(
      annotatedEvent.captureKind === 'BLE_ADVERTISEMENT_ONLY'
        ? 'ADVERTISEMENT_RECEIVED'
        : 'RAW_EVENT_COMPLETED',
      annotatedEvent.captureKind === 'BLE_ADVERTISEMENT_ONLY'
        ? `GAO advertisement from ${annotatedEvent.sensorMac}`
        : `2.0s / ${annotatedEvent.actualSamplesPerAxis}-sample window processed`,
      validation.issues.length > 0
        ? validation.issues.join(' ')
        : `Sensor ${annotatedEvent.sensorMac} via GAO ${annotatedEvent.gatewayId}`,
      validation.isValid ? 'INFO' : 'WARNING',
      matchedCompId,
      activeSess?.id ?? null
    );

    this.appendTimeline(
      'AI_CLASSIFICATION_COMPLETED',
      `AI Classifier: ${prediction.predictedClass} (${prediction.score.toFixed(2)})`,
      prediction.explanation,
      prediction.predictedClass === 'NORMAL_HANDLING' ? 'INFO' : 'WARNING',
      matchedCompId,
      activeSess?.id ?? null
    );

    this.appendTimeline(
      'POLICY_DECISION_CREATED',
      `Policy Decision: ${policy.decision}`,
      policy.reason,
      policy.decision === 'ELIGIBLE'
        ? 'SUCCESS'
        : policy.decision === 'REVIEW_REQUIRED'
        ? 'WARNING'
        : 'CRITICAL',
      matchedCompId,
      activeSess?.id ?? null
    );

    // Trigger OPEN_INSPECTION_TRAY once if Rule B fired
    let autoCmd: ControllerCommand | null = null;
    if (policy.autoTrayRequestTriggered) {
      autoCmd = this.dispatchControllerCommand(
        'OPEN_INSPECTION_TRAY',
        'OPEN',
        `Auto-triggered by Rule B (${prediction.predictedClass} score ${prediction.score.toFixed(2)})`,
        'POLICY_ENGINE',
        options
      );
    }

    // Create append-only Inspection Record
    const comp = this.state.components.find((c) => c.id === matchedCompId);
    const record: InspectionRecord = {
      recordId: `REC-${new Date().getFullYear()}-${String(
        this.state.records.length + 1
      ).padStart(4, '0')}`,
      componentId: matchedCompId ?? 'UNKNOWN',
      componentCode: comp?.componentCode ?? 'UNKNOWN_COMPONENT',
      bleSensorIdentity: annotatedEvent.sensorMac,
      sessionId: activeSess?.id ?? 'UNASSOCIATED',
      eventId: annotatedEvent.id,
      eventTimestamp: annotatedEvent.eventTimestamp,
      handlingClassification: prediction.predictedClass,
      classificationScore: prediction.score,
      aiModelVersion: prediction.modelVersion,
      decision: policy.decision,
      decisionReason: policy.reason,
      eventDataQuality: validation.qualityBadge,
      trayCommand: autoCmd ? autoCmd.commandType : null,
      commandId: autoCmd ? autoCmd.commandId : null,
      controllerAck: autoCmd ? autoCmd.status : 'NONE',
      physicalSwitchConfirmation: `SW1(TrayOPEN)=${this.state.hardware.switches.sw1TrayOpenConfirmed} · SW2(GateCLOSED)=${this.state.hardware.switches.sw2GateClosedConfirmed}`,
      releaseGateState: this.state.hardware.switches.sw2GateClosedConfirmed
        ? 'CLOSED_SWITCH_CONFIRMED'
        : 'UNCONFIRMED_TRANSITION',
      eStopState: this.state.hardware.eStop.active
        ? 'ACTIVE_HARDWIRED_STOP'
        : 'CLEAR',
      visualInspectionIds: [],
      visualReviewFindings: 'Pending operator visual review',
      operatorNotes: '',
      operatorIdentity: `${this.state.currentUser.displayName} (${this.state.currentUser.badgeId})`,
      createdAt: new Date().toISOString(),
      dataSource: annotatedEvent.dataSource,
    };

    this.state.events = [annotatedEvent, ...this.state.events].slice(0, 40);
    this.state.features = [features, ...this.state.features].slice(0, 60);
    this.state.predictions = [prediction, ...this.state.predictions].slice(0, 60);
    this.state.policyEvaluations = [
      policy,
      ...this.state.policyEvaluations,
    ].slice(0, 60);
    this.state.records = [record, ...this.state.records];

    this.appendAudit(
      'INSPECTION_RECORD_CREATED',
      'InspectionRecord',
      record.recordId,
      `Decision=${record.decision}, Class=${record.handlingClassification} (${record.classificationScore.toFixed(2)}), Quality=${record.eventDataQuality}`
    );

    this.emit();
    return record;
  }

  dispatchControllerCommand(
    commandType: CommandType,
    targetState: 'OPEN' | 'CLOSED',
    reason: string,
    requestedBy: string = this.state.currentUser.displayName,
    options?: {
      customCommandId?: string;
      simulateMissingSwitchFeedback?: boolean;
    }
  ): ControllerCommand {
    const nowIso = new Date().toISOString();
    const commandId =
      options?.customCommandId ??
      `CMD-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;

    // Reject duplicate command ID
    if (this.state.commands.some((c) => c.commandId === commandId)) {
      const rejected: ControllerCommand = {
        commandId,
        sessionId: this.state.activeSessionId,
        componentId: this.state.activeComponentId,
        commandType,
        targetState,
        status: 'REJECTED',
        createdAt: nowIso,
        sentAt: null,
        ackAt: null,
        confirmedAt: null,
        completedAt: null,
        reason,
        errorMessage: `Duplicate commandId "${commandId}" rejected.`,
        isSimulated: this.state.settings.operatingMode === 'DEMO',
        requestedBy,
      };
      this.state.commands = [rejected, ...this.state.commands];
      this.appendAudit(
        'COMMAND_REJECTED_DUPLICATE',
        'ControllerCommand',
        commandId,
        rejected.errorMessage!
      );
      this.emit();
      return rejected;
    }

    const activeSess = this.state.sessions.find(
      (s) => s.id === this.state.activeSessionId
    );
    const safety = evaluateControllerSafetyGate(
      commandType,
      targetState,
      this.state.hardware,
      activeSess?.currentDecision ?? null,
      activeSess?.inspectionLatch ?? false
    );

    if (!safety.allowed) {
      const blockedCmd: ControllerCommand = {
        commandId,
        sessionId: this.state.activeSessionId,
        componentId: this.state.activeComponentId,
        commandType,
        targetState,
        status: 'REJECTED',
        createdAt: nowIso,
        sentAt: null,
        ackAt: null,
        confirmedAt: null,
        completedAt: null,
        reason,
        errorMessage: safety.blockReason,
        isSimulated: this.state.settings.operatingMode === 'DEMO',
        requestedBy,
      };
      this.state.commands = [blockedCmd, ...this.state.commands];
      this.appendTimeline(
        'FAULT_OR_INTERLOCK',
        `Command ${commandType} blocked`,
        safety.blockReason ?? 'Safety gate blocked command.',
        'CRITICAL'
      );
      this.appendAudit(
        'COMMAND_BLOCKED_SAFETY',
        'ControllerCommand',
        commandId,
        `${commandType} (${targetState}) blocked: ${safety.blockReason}`
      );
      this.emit();
      return blockedCmd;
    }

    const txEntry = {
      id: `ser-tx-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: nowIso,
      direction: 'TX' as const,
      category: 'CMD' as const,
      payload: {
        cat: 'CMD',
        cmd_id: commandId,
        cmd: commandType,
        target: targetState,
        synthetic: this.state.settings.operatingMode === 'DEMO',
      },
      isSimulated: this.state.settings.operatingMode === 'DEMO',
    };

    const ackIso = new Date(Date.now() + 35).toISOString();
    const ackEntry = {
      id: `ser-ack-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      timestamp: ackIso,
      direction: 'RX' as const,
      category: 'ACK' as const,
      payload: { cat: 'ACK', cmd_id: commandId, cmd: commandType },
      isSimulated: this.state.settings.operatingMode === 'DEMO',
    };

    this.state.serialLogs = [ackEntry, txEntry, ...this.state.serialLogs].slice(
      0,
      100
    );

    // Handle missing switch feedback fault scenario for OPEN_INSPECTION_TRAY
    if (
      commandType === 'OPEN_INSPECTION_TRAY' &&
      options?.simulateMissingSwitchFeedback
    ) {
      const faultIso = new Date(Date.now() + 90).toISOString();
      const faultEntry = {
        id: `ser-fault-${Date.now()}`,
        timestamp: faultIso,
        direction: 'RX' as const,
        category: 'FAULT' as const,
        payload: {
          cat: 'FAULT',
          cmd_id: commandId,
          code: 'SW1_TIMEOUT',
          msg: 'Tray OPEN switch (D2) did not confirm within movement window.',
        },
        isSimulated: true,
      };
      this.state.serialLogs = [faultEntry, ...this.state.serialLogs].slice(0, 100);

      const timedOutCmd: ControllerCommand = {
        commandId,
        sessionId: this.state.activeSessionId,
        componentId: this.state.activeComponentId,
        commandType,
        targetState,
        status: 'TIMEOUT',
        createdAt: nowIso,
        sentAt: nowIso,
        ackAt: ackIso,
        confirmedAt: null,
        completedAt: null,
        reason,
        errorMessage:
          'ACK received, but SW1 (Tray OPEN) switch confirmation timed out. Release inhibit retained.',
        isSimulated: true,
        requestedBy,
      };
      this.state.commands = [timedOutCmd, ...this.state.commands];
      this.state.hardware = {
        ...this.state.hardware,
        arduino: {
          ...this.state.hardware.arduino,
          faultState: 'SW1_FEEDBACK_TIMEOUT',
          lastResponseAt: faultIso,
          lastMessage: JSON.stringify(faultEntry.payload),
        },
        trayServo: {
          ...this.state.hardware.trayServo,
          state: 'FAULT',
          currentCommandId: null,
          lastCommandId: commandId,
          ackState: 'ACK_RECEIVED',
          timeoutOrFault: 'SW1 tray-OPEN switch confirmation missing.',
        },
        releaseGateServo: {
          ...this.state.hardware.releaseGateServo,
          releaseInhibited: true,
          inhibitReason: 'Tray switch feedback timeout fault latched.',
        },
        switches: {
          ...this.state.hardware.switches,
          sw1TrayOpenConfirmed: false,
        },
      };
      this.appendTimeline(
        'FAULT_OR_INTERLOCK',
        'Tray switch confirmation timeout',
        'ACK received, but SW1 (D2) failed to confirm physical opening.',
        'CRITICAL'
      );
      this.emit();
      return timedOutCmd;
    }

    const doneIso = new Date(Date.now() + 80).toISOString();

    if (commandType === 'OPEN_INSPECTION_TRAY') {
      const doneEntry = {
        id: `ser-done-${Date.now()}`,
        timestamp: doneIso,
        direction: 'RX' as const,
        category: 'DONE' as const,
        payload: {
          cat: 'DONE',
          cmd_id: commandId,
          cmd: 'OPEN_INSPECTION_TRAY',
          sw1_tray_open: 1,
        },
        isSimulated: true,
      };
      this.state.serialLogs = [doneEntry, ...this.state.serialLogs].slice(0, 100);
      const completedCmd: ControllerCommand = {
        commandId,
        sessionId: this.state.activeSessionId,
        componentId: this.state.activeComponentId,
        commandType,
        targetState: 'OPEN',
        status: 'DONE',
        createdAt: nowIso,
        sentAt: nowIso,
        ackAt: ackIso,
        confirmedAt: doneIso,
        completedAt: doneIso,
        reason,
        errorMessage: null,
        isSimulated: this.state.settings.operatingMode === 'DEMO',
        requestedBy,
      };
      this.state.commands = [completedCmd, ...this.state.commands];
      this.state.hardware = {
        ...this.state.hardware,
        arduino: {
          ...this.state.hardware.arduino,
          lastResponseAt: doneIso,
          lastMessage: JSON.stringify(doneEntry.payload),
        },
        trayServo: {
          ...this.state.hardware.trayServo,
          state: 'OPEN_COMMANDED',
          currentCommandId: null,
          lastCommandId: commandId,
          ackState: 'ACK_RECEIVED',
          timeoutOrFault: null,
        },
        switches: {
          ...this.state.hardware.switches,
          sw1TrayOpenConfirmed: true,
        },
      };
      this.appendTimeline(
        'TRAY_COMMAND_SENT',
        `Tray command sent (${commandId})`,
        reason,
        'INFO'
      );
      this.appendTimeline(
        'CONTROLLER_ACK_RECEIVED',
        `Controller ACK received (${commandId})`,
        'Firmware accepted OPEN_INSPECTION_TRAY (ACK ≠ physical confirmation).',
        'INFO'
      );
      this.appendTimeline(
        'TRAY_OPEN_SWITCH_CONFIRMED',
        'SW1 confirmed tray OPEN (DEMO / SYNTHETIC)',
        `Simulated SW1 (Pin D2) confirmed tray OPEN for ${commandId}. Release gate remains CLOSED.`,
        'WARNING'
      );
      this.appendAudit(
        'TRAY_OPEN_COMPLETED',
        'ControllerCommand',
        commandId,
        `OPEN_INSPECTION_TRAY completed with simulated SW1 confirmation.`
      );
      this.emit();
      return completedCmd;
    }

    // SET_RELEASE_GATE: Hardware only has SW2 (gate CLOSED). Never claim "gate OPEN — switch confirmed"!
    const gateClosed = targetState === 'CLOSED';
    const stateEntry = {
      id: `ser-gate-${Date.now()}`,
      timestamp: doneIso,
      direction: 'RX' as const,
      category: 'STATE' as const,
      payload: {
        cat: 'STATE',
        cmd_id: commandId,
        cmd: 'SET_RELEASE_GATE',
        target: targetState,
        sw2_gate_closed: gateClosed ? 1 : 0,
        note: gateClosed
          ? 'SW2 confirmed CLOSED'
          : 'No gate-OPEN switch installed; state is UNCONFIRMED',
      },
      isSimulated: true,
    };
    this.state.serialLogs = [stateEntry, ...this.state.serialLogs].slice(0, 100);
    const gateCmd: ControllerCommand = {
      commandId,
      sessionId: this.state.activeSessionId,
      componentId: this.state.activeComponentId,
      commandType,
      targetState,
      status: gateClosed ? 'DONE' : 'ACK',
      createdAt: nowIso,
      sentAt: nowIso,
      ackAt: ackIso,
      confirmedAt: gateClosed ? doneIso : null,
      completedAt: gateClosed ? doneIso : null,
      reason,
      errorMessage: gateClosed
        ? null
        : 'No dedicated gate-OPEN switch installed; physical OPEN state remains UNCONFIRMED.',
      isSimulated: this.state.settings.operatingMode === 'DEMO',
      requestedBy,
    };
    this.state.commands = [gateCmd, ...this.state.commands];
    this.state.hardware = {
      ...this.state.hardware,
      arduino: {
        ...this.state.hardware.arduino,
        lastResponseAt: doneIso,
        lastMessage: JSON.stringify(stateEntry.payload),
      },
      releaseGateServo: {
        ...this.state.hardware.releaseGateServo,
        state: gateClosed ? 'CLOSED' : 'RELEASE_REQUESTED_UNCONFIRMED',
        currentCommandId: null,
        lastCommandId: commandId,
        ackState: 'ACK_RECEIVED',
      },
      switches: {
        ...this.state.hardware.switches,
        sw2GateClosedConfirmed: gateClosed,
      },
    };
    this.appendAudit(
      'RELEASE_GATE_COMMANDED',
      'ControllerCommand',
      commandId,
      `SET_RELEASE_GATE target=${targetState}. SW2 closed=${gateClosed}.`
    );
    this.emit();
    return gateCmd;
  }

  runSimulatorScenario(scenarioId: SimulatorScenarioId): void {
    const desc = SIMULATOR_SCENARIOS.find((s) => s.id === scenarioId);
    const nowIso = new Date().toISOString();
    const activeComp = this.state.components.find(
      (c) => c.id === this.state.activeComponentId
    );
    const sensorMac = activeComp?.bleSensorMac ?? 'C4:7C:8D:6A:11:01';

    // Reset transient transport faults before applying selected hardware scenario
    const hw: HardwareState = {
      ...this.state.hardware,
      gateway: { ...this.state.hardware.gateway, connected: true, mqttConnected: true },
      mqttBroker: { ...this.state.hardware.mqttBroker, connected: true, authenticated: true },
      arduino: {
        ...this.state.hardware.arduino,
        connected: true,
        heartbeatTimeoutLatched: false,
        heartbeatAgeSec: 0.2,
        lastHeartbeatAt: nowIso,
        faultState: null,
      },
      eStop: { ...this.state.hardware.eStop, active: false, faultText: null },
      releaseGateServo: {
        ...this.state.hardware.releaseGateServo,
        releaseInhibited: false,
        inhibitReason: null,
      },
      trayServo: {
        ...this.state.hardware.trayServo,
        timeoutOrFault: null,
      },
    };

    if (scenarioId === 'GATEWAY_OFFLINE') {
      hw.gateway = { ...hw.gateway, connected: false, mqttConnected: false, rssi: null };
      hw.releaseGateServo.releaseInhibited = true;
      hw.releaseGateServo.inhibitReason = 'GAO 217030 gateway offline.';
    } else if (scenarioId === 'MQTT_CONNECTION_LOST') {
      hw.mqttBroker = { ...hw.mqttBroker, connected: false, authenticated: false };
      hw.gateway = { ...hw.gateway, mqttConnected: false };
      hw.releaseGateServo.releaseInhibited = true;
      hw.releaseGateServo.inhibitReason = 'MQTT broker (port 61613) disconnected.';
    } else if (scenarioId === 'ARDUINO_USB_DISCONNECTED') {
      hw.arduino = {
        ...hw.arduino,
        connected: false,
        faultState: 'USB_SERIAL_DISCONNECTED',
      };
      hw.releaseGateServo.releaseInhibited = true;
      hw.releaseGateServo.inhibitReason = 'Arduino UNO R3 USB serial disconnected.';
    } else if (scenarioId === 'ESTOP_ACTIVATED') {
      hw.eStop = {
        ...hw.eStop,
        active: true,
        faultText: 'Hardwired E-STOP NC loop opened (Pin D5 active). Servo power removed.',
      };
      hw.releaseGateServo.releaseInhibited = true;
      hw.releaseGateServo.inhibitReason = 'Hardwired E-STOP active.';
    } else if (scenarioId === 'CONTROLLER_HEARTBEAT_TIMEOUT') {
      hw.arduino = {
        ...hw.arduino,
        heartbeatAgeSec: 6.4,
        heartbeatTimeoutLatched: true,
        faultState: 'HEARTBEAT_TIMEOUT_OVER_5S',
      };
      hw.releaseGateServo.releaseInhibited = true;
      hw.releaseGateServo.inhibitReason =
        'Controller heartbeat age exceeded 5.0s D2 limit.';
    }

    this.state.hardware = hw;
    this.state.simulator = {
      ...this.state.simulator,
      running: true,
      paused: false,
      selectedScenario: scenarioId,
      tickCount: this.state.simulator.tickCount + 1,
      lastScenarioRunAt: nowIso,
      lastExpectedSummary: desc?.expectedHardwareEffect ?? null,
    };

    // For pure hardware-fault scenarios, log the fault directly and also run a telemetry check
    if (
      scenarioId === 'GATEWAY_OFFLINE' ||
      scenarioId === 'MQTT_CONNECTION_LOST' ||
      scenarioId === 'ARDUINO_USB_DISCONNECTED' ||
      scenarioId === 'ESTOP_ACTIVATED' ||
      scenarioId === 'CONTROLLER_HEARTBEAT_TIMEOUT'
    ) {
      const faultLog = {
        id: `ser-sim-${Date.now()}`,
        timestamp: nowIso,
        direction: 'SYSTEM' as const,
        category: 'FAULT' as const,
        payload: {
          scenario: scenarioId,
          synthetic: true,
          fault: hw.arduino.faultState ?? hw.eStop.faultText ?? hw.releaseGateServo.inhibitReason,
        },
        isSimulated: true,
      };
      this.state.serialLogs = [faultLog, ...this.state.serialLogs].slice(0, 100);
      this.appendTimeline(
        'FAULT_OR_INTERLOCK',
        `Simulator: ${desc?.label ?? scenarioId}`,
        desc?.expectedHardwareEffect ?? 'Fault condition active.',
        'CRITICAL'
      );
      this.appendAudit(
        'SIMULATOR_FAULT_INJECTED',
        'Simulator',
        scenarioId,
        desc?.description ?? scenarioId
      );
      this.emit();
      return;
    }

    this.seqCounter += 800;
    const synthEvent = generateSyntheticWindow(
      scenarioId,
      sensorMac,
      activeComp?.id ?? null,
      this.state.activeSessionId,
      this.seqCounter
    );
    this.ingestNormalizedEvent(synthEvent, {
      simulateMissingSwitchFeedback: scenarioId === 'MISSING_SWITCH_FEEDBACK',
    });
  }

  toggleSimulatorPause(): void {
    this.state = {
      ...this.state,
      simulator: {
        ...this.state.simulator,
        paused: !this.state.simulator.paused,
        running: this.state.simulator.paused,
      },
    };
    this.emit();
  }

  async resetDemoWorkspace(): Promise<void> {
    await clearPersistedState();
    this.state = createInitialSeedState();
    await savePersistedState(this.state);
    this.emit();
  }

  addVisualInspection(input: {
    componentId: string;
    sessionId: string;
    captureSource: 'WEBCAM' | 'UPLOAD';
    imageDataUrl: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    geminiObservations: string | null;
    geminiStatus: VisualInspection['geminiStatus'];
    geminiModel: string | null;
    manualNotes: string;
    reviewStatus: VisualReviewStatus;
  }): VisualInspection {
    const nowIso = new Date().toISOString();
    const latestRecord = this.state.records.find(
      (r) => r.sessionId === input.sessionId
    );
    const vis: VisualInspection = {
      id: `VIS-${Date.now()}`,
      componentId: input.componentId,
      sessionId: input.sessionId,
      inspectionRecordId: latestRecord?.recordId ?? null,
      captureSource: input.captureSource,
      imageDataUrl: input.imageDataUrl,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      capturedAt: nowIso,
      operatorId: this.state.currentUser.id,
      operatorName: this.state.currentUser.displayName,
      geminiObservations: input.geminiObservations,
      geminiStatus: input.geminiStatus,
      geminiModel: input.geminiModel,
      manualNotes: input.manualNotes.trim(),
      reviewStatus: input.reviewStatus,
    };

    this.state.visualInspections = [vis, ...this.state.visualInspections];
    if (latestRecord) {
      this.state.records = this.state.records.map((r) =>
        r.recordId === latestRecord.recordId
          ? {
              ...r,
              visualInspectionIds: [vis.id, ...r.visualInspectionIds],
              visualReviewFindings: `${vis.reviewStatus}: ${vis.manualNotes || vis.geminiObservations || 'Image attached'}`,
            }
          : r
      );
    }

    this.appendTimeline(
      'OPERATOR_INSPECTION_COMPLETED',
      `Visual inspection attached (${vis.captureSource})`,
      `Status=${vis.reviewStatus}. Note: visual observations never override D2 safety policy.`,
      'INFO',
      input.componentId,
      input.sessionId
    );
    this.appendAudit(
      'VISUAL_INSPECTION_SAVED',
      'VisualInspection',
      vis.id,
      `Saved ${vis.captureSource} visual evidence for ${input.componentId} (${vis.reviewStatus}).`
    );
    this.emit();
    return vis;
  }

  appendRecordAuditAnnotation(
    recordId: string,
    annotationText: string
  ): void {
    if (!annotationText.trim()) {
      throw new Error('Annotation text is required.');
    }
    const rec = this.state.records.find((r) => r.recordId === recordId);
    if (!rec) throw new Error('Inspection record not found');

    this.appendAudit(
      'INSPECTION_RECORD_ANNOTATION',
      'InspectionRecord',
      recordId,
      `Append-only operator annotation: ${annotationText.trim()}`,
      rec.operatorNotes || '(empty)',
      annotationText.trim()
    );
    this.emit();
  }

  trainDemoModelValidation(): void {
    // Runs a session-grouped synthetic validation sweep across 90 synthetic sessions (30/class)
    const classes: HandlingClass[] = [
      'NORMAL_HANDLING',
      'IMPACT',
      'REPEATED_ROUGH_HANDLING',
    ];
    const scenarioMap: Record<HandlingClass, SimulatorScenarioId[]> = {
      NORMAL_HANDLING: ['NORMAL_CARRYING', 'CONTROLLED_ROTATION'],
      IMPACT: ['PADDED_IMPACT'],
      REPEATED_ROUGH_HANDLING: ['REPEATED_ROUGH_HANDLING'],
    };

    const cm = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    let oorCount = 0;
    const totalPerClass = 30;
    const t0 = performance.now();

    for (let cIdx = 0; cIdx < classes.length; cIdx++) {
      const trueCls = classes[cIdx];
      const scens = scenarioMap[trueCls];
      for (let k = 0; k < totalPerClass; k++) {
        const scen = scens[k % scens.length];
        const evt = generateSyntheticWindow(
          scen,
          'C4:7C:8D:6A:11:01',
          'comp-001',
          `VAL-SESS-${cIdx}-${k}`,
          10000 + k * 800,
          700 + cIdx * 100 + k
        );
        const val = validateAndAssociateEvent(
          evt,
          this.state.components,
          this.state.bleDevices,
          {
            ...this.state.hardware,
            gateway: { ...this.state.hardware.gateway, connected: true },
            mqttBroker: { ...this.state.hardware.mqttBroker, connected: true },
          },
          []
        );
        const feat = extractFeatures(evt);
        if (feat.outOfRange) oorCount++;
        const pred = classifyHandling(evt, val, feat, this.state.activeModelVersion);
        const predIdx =
          pred.predictedClass === 'NORMAL_HANDLING'
            ? 0
            : pred.predictedClass === 'IMPACT'
            ? 1
            : 2;
        cm[cIdx][predIdx]++;
      }
    }

    const elapsedMs = Math.max(12, Math.round(performance.now() - t0));
    const impactDetected = cm[1][1] + cm[1][2] + cm[2][1] + cm[2][2];
    const detectionRate = Number((impactDetected / (totalPerClass * 2)).toFixed(3));
    const falseInspections = cm[0][1] + cm[0][2];
    const falseInspectionRate = Number((falseInspections / totalPerClass).toFixed(3));

    const newVersion = `d2-rf-v1.${this.state.aiModels.length}-demo`;
    const newModel = {
      version: newVersion,
      featureVersion: FEATURE_EXTRACTION_VERSION,
      algorithm: 'RandomForestClassifier' as const,
      status: 'DEMONSTRATION_ONLY' as const,
      calibrationStatus: 'UNCALIBRATED_ESTIMATE' as const,
      trainedAt: new Date().toISOString(),
      datasetVersion: `d2-synth-session-split-${totalPerClass * 3}`,
      splitStrategy: 'SESSION_GROUPED_STRATIFIED' as const,
      targetSequencesPerClass: 30,
      collectedSequences: {
        NORMAL_HANDLING: 30,
        IMPACT: 30,
        REPEATED_ROUGH_HANDLING: 30,
      },
      confusionMatrix: cm,
      achievedDetectionRate: detectionRate,
      achievedFalseInspectionRate: falseInspectionRate,
      achievedOutOfRangeRate: Number((oorCount / 90).toFixed(3)),
      meanDecisionLatencyMs: Math.round(elapsedMs / 90),
      proposedTargets: {
        minDetectionRate: 0.95,
        maxFalseInspectionRate: 0.05,
        maxLatencySec: 3.0,
      },
    };

    this.state.aiModels = [newModel, ...this.state.aiModels];
    this.state.activeModelVersion = newVersion;
    this.appendAudit(
      'AI_MODEL_DEMO_VALIDATED',
      'AiModelVersion',
      newVersion,
      `Session-grouped synthetic validation completed (Detection=${(detectionRate * 100).toFixed(1)}%, FalseInsp=${(falseInspectionRate * 100).toFixed(1)}%). Labeled DEMONSTRATION_ONLY.`
    );
    this.emit();
  }

  updateSettings(partial: Partial<AppSettings>): void {
    if (this.state.currentUser.role !== 'ADMIN') {
      throw new Error(
        'Administrator role required to modify station, MQTT, serial, or AI policy settings.'
      );
    }
    const prev = JSON.stringify({
      operatingMode: this.state.settings.operatingMode,
      stationName: this.state.settings.stationName,
      impactThreshold: this.state.settings.impactThreshold,
      normalThreshold: this.state.settings.normalThreshold,
      mqttPort: this.state.settings.mqttPort,
      serialComPort: this.state.settings.serialComPort,
    });
    const nextSettings: AppSettings = { ...this.state.settings, ...partial };
    this.state = {
      ...this.state,
      settings: nextSettings,
      hardware: {
        ...this.state.hardware,
        dataSource: nextSettings.operatingMode === 'DEMO' ? 'DEMO' : 'LIVE',
        mqttBroker: {
          ...this.state.hardware.mqttBroker,
          host: nextSettings.mqttHost,
          port: nextSettings.mqttPort,
        },
        arduino: {
          ...this.state.hardware.arduino,
          comPort: nextSettings.serialComPort,
          baudRate: nextSettings.serialBaudRate,
        },
      },
    };
    const nextStr = JSON.stringify({
      operatingMode: nextSettings.operatingMode,
      stationName: nextSettings.stationName,
      impactThreshold: nextSettings.impactThreshold,
      normalThreshold: nextSettings.normalThreshold,
      mqttPort: nextSettings.mqttPort,
      serialComPort: nextSettings.serialComPort,
    });
    this.appendAudit(
      'SETTINGS_UPDATED',
      'AppSettings',
      'station-config',
      'Administrator updated station configuration.',
      prev,
      nextStr
    );
    this.emit();
  }
}

export const d2Engine = new D2DemoEngine();
