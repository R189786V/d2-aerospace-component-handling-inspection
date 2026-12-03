import {
  AerospaceComponent,
  AppSettings,
  CommandType,
  ControllerCommand,
  D2SystemState,
  HandlingSession,
  InspectionRecord,
  SimulatorScenarioId,
  UserRole,
  VisualInspection,
  VisualReviewStatus,
} from '../types/d2';
import { d2Engine } from '../services/d2Engine';

const API_BASE = (import.meta as unknown as { env?: Record<string, string> }).env
  ?.VITE_API_BASE_URL ?? '';

export interface GeminiVisualAnalysisResponse {
  available: boolean;
  model: string | null;
  observations: string;
  disclaimer: string;
  error?: string;
}

/**
 * Unified API abstraction layer:
 * In DEMO MODE (Google AI Studio preview), routes through the in-app D2 engine + IndexedDB store.
 * In LIVE MODE, forwards REST requests to the Python FastAPI backend (/api/*).
 * Gemini visual analysis ALWAYS calls the server-side proxy (/api/visual-inspections/analyze).
 */
export const d2Api = {
  async initialize(): Promise<D2SystemState> {
    return d2Engine.init();
  },

  subscribe(listener: (state: D2SystemState) => void): () => void {
    return d2Engine.subscribe(listener);
  },

  getState(): D2SystemState {
    return d2Engine.getState();
  },

  switchRole(role: UserRole): void {
    d2Engine.switchUserRole(role);
  },

  setActiveComponent(componentId: string): void {
    d2Engine.setActiveComponent(componentId);
  },

  async registerComponent(input: {
    componentCode: string;
    name: string;
    serialNumber: string;
    category: string;
    bleSensorMac: string;
    notes: string;
  }): Promise<AerospaceComponent> {
    if (d2Engine.getState().settings.operatingMode === 'LIVE' && API_BASE) {
      const res = await fetch(`${API_BASE}/api/components`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error(await res.text());
    }
    return d2Engine.registerComponent(input);
  },

  async updateComponent(
    id: string,
    updates: {
      name: string;
      serialNumber: string;
      category: string;
      bleSensorMac: string;
      notes: string;
    }
  ): Promise<AerospaceComponent> {
    return d2Engine.updateComponent(id, updates);
  },

  async startNewSession(componentId: string): Promise<HandlingSession> {
    return d2Engine.createSessionForComponent(componentId, true);
  },

  async resetSession(sessionId: string, notes: string): Promise<HandlingSession> {
    return d2Engine.performManualReset(sessionId, notes);
  },

  async sendControllerCommand(
    commandType: CommandType,
    targetState: 'OPEN' | 'CLOSED',
    reason: string
  ): Promise<ControllerCommand> {
    return d2Engine.dispatchControllerCommand(commandType, targetState, reason);
  },

  runScenario(scenarioId: SimulatorScenarioId): void {
    d2Engine.runSimulatorScenario(scenarioId);
  },

  toggleSimulatorPause(): void {
    d2Engine.toggleSimulatorPause();
  },

  async resetDemoWorkspace(): Promise<void> {
    return d2Engine.resetDemoWorkspace();
  },

  async analyzeImageWithGemini(
    imageDataUrl: string,
    componentCode: string,
    sessionId: string
  ): Promise<GeminiVisualAnalysisResponse> {
    try {
      const res = await fetch(`${API_BASE}/api/visual-inspections/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl,
          componentCode,
          sessionId,
        }),
      });
      const data = (await res.json()) as GeminiVisualAnalysisResponse;
      if (!res.ok) {
        return {
          available: false,
          model: null,
          observations: '',
          disclaimer:
            'Visual analysis unavailable. Manual inspection remains required.',
          error: data.error ?? `HTTP ${res.status}`,
        };
      }
      return data;
    } catch (err) {
      return {
        available: false,
        model: null,
        observations: '',
        disclaimer:
          'Visual analysis service unreachable. Continue with manual inspection.',
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  },

  saveVisualInspection(input: {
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
    return d2Engine.addVisualInspection(input);
  },

  appendRecordAnnotation(recordId: string, text: string): void {
    d2Engine.appendRecordAuditAnnotation(recordId, text);
  },

  trainDemoModel(): void {
    d2Engine.trainDemoModelValidation();
  },

  updateSettings(partial: Partial<AppSettings>): void {
    d2Engine.updateSettings(partial);
  },

  async testConnection(
    target: 'MQTT' | 'SERIAL'
  ): Promise<{ ok: boolean; detail: string }> {
    const { settings } = d2Engine.getState();
    if (settings.operatingMode === 'DEMO') {
      return {
        ok: true,
        detail:
          target === 'MQTT'
            ? `DEMO / SYNTHETIC: Simulated broker check passed (${settings.mqttHost}:${settings.mqttPort}, anonymous disabled).`
            : `DEMO / SYNTHETIC: Simulated UNO serial loopback passed (${settings.serialComPort} @ ${settings.serialBaudRate} baud).`,
      };
    }
    try {
      const endpoint =
        target === 'MQTT' ? '/api/hardware/gateway' : '/api/hardware/controller';
      const res = await fetch(`${API_BASE}${endpoint}`);
      if (!res.ok) {
        return { ok: false, detail: `Backend returned HTTP ${res.status}` };
      }
      return { ok: true, detail: `${target} endpoint reachable.` };
    } catch (err) {
      return {
        ok: false,
        detail:
          err instanceof Error
            ? `Live ${target} backend unreachable: ${err.message}`
            : 'Connection failed',
      };
    }
  },

  exportRecordsCsv(records: InspectionRecord[]): string {
    const headers = [
      'recordId',
      'componentCode',
      'bleSensorIdentity',
      'sessionId',
      'eventTimestamp',
      'handlingClassification',
      'classificationScore',
      'aiModelVersion',
      'decision',
      'eventDataQuality',
      'trayCommand',
      'commandId',
      'controllerAck',
      'physicalSwitchConfirmation',
      'releaseGateState',
      'eStopState',
      'visualReviewFindings',
      'operatorIdentity',
      'dataSource',
      'decisionReason',
    ];
    const escape = (v: unknown) => {
      const s = String(v ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = records.map((r) =>
      [
        r.recordId,
        r.componentCode,
        r.bleSensorIdentity,
        r.sessionId,
        r.eventTimestamp,
        r.handlingClassification,
        r.classificationScore,
        r.aiModelVersion,
        r.decision,
        r.eventDataQuality,
        r.trayCommand ?? '',
        r.commandId ?? '',
        r.controllerAck,
        r.physicalSwitchConfirmation,
        r.releaseGateState,
        r.eStopState,
        r.visualReviewFindings,
        r.operatorIdentity,
        r.dataSource,
        r.decisionReason,
      ]
        .map(escape)
        .join(',')
    );
    return [headers.join(','), ...rows].join('\n');
  },
};
