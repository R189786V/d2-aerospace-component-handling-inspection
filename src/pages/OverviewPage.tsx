import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { SimulatorToolbar } from '../components/SimulatorToolbar';
import {
  ClassificationTag,
  ConnectionStatusText,
  DataSourceNotice,
  DecisionTag,
} from '../components/StatusText';
import { D2SystemState } from '../types/d2';
import { NavPageId } from '../components/LayoutShell';

interface OverviewPageProps {
  state: D2SystemState;
  onNavigate: (page: NavPageId) => void;
}

export function OverviewPage({ state, onNavigate }: OverviewPageProps) {
  const [resetNotes, setResetNotes] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  const activeComponent =
    state.components.find((c) => c.id === state.activeComponentId) ??
    state.components[0];
  const activeSession = state.sessions.find(
    (s) => s.id === state.activeSessionId
  );
  const latestEvent =
    state.events.find((e) => e.componentId === activeComponent?.id) ??
    state.events[0];
  const latestPrediction = latestEvent
    ? state.predictions.find((p) => p.eventId === latestEvent.id)
    : state.predictions[0];
  const latestPolicy = latestEvent
    ? state.policyEvaluations.find((p) => p.eventId === latestEvent.id)
    : state.policyEvaluations[0];

  const activeSessionsCount = state.sessions.filter(
    (s) => s.status !== 'CLOSED_RESET'
  ).length;
  const normalCount = state.records.filter(
    (r) => r.handlingClassification === 'NORMAL_HANDLING'
  ).length;
  const inspectionReqCount = state.records.filter(
    (r) => r.decision === 'INSPECTION_REQUIRED'
  ).length;
  const reviewReqCount = state.records.filter(
    (r) => r.decision === 'REVIEW_REQUIRED'
  ).length;

  const hwLinksUp = [
    state.hardware.gateway.connected,
    state.hardware.mqttBroker.connected,
    state.hardware.arduino.connected,
    !state.hardware.eStop.active,
  ].filter(Boolean).length;

  const isDemo = state.settings.operatingMode === 'DEMO';

  const handleRequestRelease = async () => {
    const cmd = await d2Api.sendControllerCommand(
      'SET_RELEASE_GATE',
      'OPEN',
      `Operator explicit release request for ${activeComponent?.componentCode ?? 'component'}`
    );
    if (cmd.status === 'REJECTED') {
      setActionFeedback({
        type: 'err',
        msg: cmd.errorMessage ?? 'Release gate command blocked by safety policy.',
      });
    } else {
      setActionFeedback({
        type: 'ok',
        msg: `Command ${cmd.commandId} sent (State: ${cmd.status}). Note: hardware has no gate-OPEN switch; physical open remains UNCONFIRMED.`,
      });
    }
  };

  const handleManualReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    try {
      const nextSess = await d2Api.resetSession(activeSession.id, resetNotes);
      setResetNotes('');
      setActionFeedback({
        type: 'ok',
        msg: `Inspection latch cleared and session ${activeSession.id} closed. Opened new session ${nextSess.id}.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Reset failed.',
      });
    }
  };

  const currentDecision =
    activeSession?.currentDecision ??
    latestPolicy?.decision ??
    'REVIEW_REQUIRED';

  const decisionBannerStyle =
    currentDecision === 'ELIGIBLE'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
      : currentDecision === 'INSPECTION_REQUIRED'
      ? 'bg-orange-50 border-orange-200 text-orange-950'
      : 'bg-indigo-50 border-indigo-200 text-indigo-950';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Station Overview
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time component handling state, deterministic policy output, and physical station interlocks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DataSourceNotice source={isDemo ? 'DEMO' : 'LIVE'} />
          <label htmlFor="overview-active-comp" className="sr-only">
            Active Component
          </label>
          <select
            id="overview-active-comp"
            value={activeComponent?.id ?? ''}
            onChange={(e) => d2Api.setActiveComponent(e.target.value)}
            className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800"
          >
            {state.components.map((c) => (
              <option key={c.id} value={c.id}>
                {c.componentCode} — {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <SimulatorToolbar
        simulator={state.simulator}
        operatingMode={state.settings.operatingMode}
      />

      {/* 6 KPI Cards derived strictly from database/store */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Registered Components</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {state.components.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Active Sessions</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {activeSessionsCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">NORMAL_HANDLING</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {normalCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">INSPECTION_REQUIRED</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-orange-700 mt-1">
            {inspectionReqCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">REVIEW_REQUIRED</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-indigo-700 mt-1">
            {reviewReqCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Hardware Links</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              hwLinksUp === 4 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {hwLinksUp}/4
          </div>
        </div>
      </div>

      {actionFeedback && (
        <div
          className={`border rounded-lg px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            actionFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{actionFeedback.msg}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 2-column grid: Active Component + Decision & Classification | Physical Station State */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          {/* Active Component Card */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Active Component & Handling Session
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  {activeComponent?.name ?? 'None selected'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('components')}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 whitespace-nowrap"
              >
                Manage Components <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <dt className="text-slate-500">Component ID</dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {activeComponent?.componentCode ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">BLE Sensor Identity</dt>
                <dd className="font-mono text-slate-900 mt-0.5">
                  {activeComponent?.bleSensorMac ?? 'UNASSIGNED'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Active Session ID</dt>
                <dd className="font-mono font-semibold text-slate-900 mt-0.5">
                  {activeSession?.id ?? '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last Event Timestamp</dt>
                <dd className="font-mono tabular-nums text-slate-800 mt-0.5">
                  {latestEvent
                    ? new Date(latestEvent.eventTimestamp).toLocaleTimeString()
                    : 'No events yet'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Latest Classification</dt>
                <dd className="mt-0.5">
                  <ClassificationTag
                    cls={
                      latestPrediction?.predictedClass ??
                      activeSession?.latestClassification ??
                      'UNCLASSIFIED'
                    }
                  />
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">
                  Score (Uncalibrated)
                </dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                  {latestPrediction
                    ? `${latestPrediction.score.toFixed(2)} (${latestPrediction.treeVotes}/${latestPrediction.totalTrees} trees)`
                    : '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Handling Classification + Deterministic Policy Decision */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  AI Handling Classification
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {latestPrediction?.modelVersion ?? state.activeModelVersion}
                </span>
              </div>

              <div className="pt-1">
                <ClassificationTag
                  cls={latestPrediction?.predictedClass ?? 'UNCLASSIFIED'}
                />
                <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                  Uncalibrated Score:{' '}
                  <strong className="text-slate-900">
                    {latestPrediction ? latestPrediction.score.toFixed(3) : '—'}
                  </strong>
                  {' · '}
                  {latestPrediction
                    ? new Date(latestPrediction.analyzedAt).toLocaleTimeString()
                    : '—'}
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {latestPrediction?.explanation ??
                  'Run a scenario or capture sensor data to run the D2 Random Forest classifier.'}
              </p>

              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                Demonstration-only uncalibrated estimate. An IMPACT result does not prove physical component damage.
              </div>
            </section>

            <section
              className={`border rounded-lg p-5 space-y-3 ${decisionBannerStyle}`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Policy Decision</h2>
                <DecisionTag decision={currentDecision} />
              </div>

              <p className="text-xs leading-relaxed">
                {latestPolicy?.reason ??
                  activeSession?.latchReason ??
                  'Awaiting verified complete event window.'}
              </p>

              <div className="pt-2 border-t border-black/10 space-y-2">
                {currentDecision === 'ELIGIBLE' &&
                  !activeSession?.inspectionLatch && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium">
                        ELIGIBLE does not auto-open the release gate. Explicit operator request required:
                      </div>
                      <button
                        type="button"
                        onClick={handleRequestRelease}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
                      >
                        <Unlock className="w-3.5 h-3.5" />
                        Request Release Gate Open
                      </button>
                    </div>
                  )}

                {activeSession?.inspectionLatch && (
                  <form onSubmit={handleManualReset} className="space-y-2">
                    <div className="text-[11px] font-semibold">
                      Inspection Latch Active — Manual Review & Reset Required
                    </div>
                    <input
                      type="text"
                      value={resetNotes}
                      onChange={(e) => setResetNotes(e.target.value)}
                      placeholder="Enter operator visual/handling review notes..."
                      className="w-full text-xs bg-white border border-orange-300 rounded px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Clear Latch & Start New Session
                    </button>
                  </form>
                )}

                {!activeSession?.inspectionLatch &&
                  currentDecision === 'REVIEW_REQUIRED' && (
                    <button
                      type="button"
                      onClick={() => onNavigate('ai')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-700 text-white hover:bg-indigo-800 whitespace-nowrap"
                    >
                      Open AI & Visual Inspection
                    </button>
                  )}
              </div>
            </section>
          </div>
        </div>

        {/* Right Column: Physical Station State */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700" />
              Physical Station State
            </h2>
            <DataSourceNotice source={state.hardware.dataSource} />
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-800">
                  Inspection Tray (MG996R · D9)
                </div>
                <div className="text-slate-500">
                  SW1 (D2) physical switch feedback
                </div>
              </div>
              <span
                className={`font-mono font-semibold whitespace-nowrap ${
                  state.hardware.switches.sw1TrayOpenConfirmed
                    ? 'text-orange-700'
                    : 'text-slate-700'
                }`}
              >
                {state.hardware.switches.sw1TrayOpenConfirmed
                  ? `OPEN · SW1 CONFIRMED${isDemo ? ' (SIM)' : ''}`
                  : 'NOT OPEN / UNCONFIRMED'}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-800">
                  Release Gate (MG996R · D10)
                </div>
                <div className="text-slate-500">
                  SW2 (D3) confirms CLOSED only (no gate-OPEN switch)
                </div>
              </div>
              <span
                className={`font-mono font-semibold whitespace-nowrap inline-flex items-center gap-1 ${
                  state.hardware.switches.sw2GateClosedConfirmed
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {state.hardware.switches.sw2GateClosedConfirmed ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    CLOSED · SW2 CONFIRMED
                  </>
                ) : (
                  'UNCONFIRMED (No OPEN switch)'
                )}
              </span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <div>
                <div className="font-medium text-slate-800">
                  Emergency Stop (D5 Aux)
                </div>
                <div className="text-slate-500">
                  Hardwired relay-coil interruption
                </div>
              </div>
              {state.hardware.eStop.active ? (
                <span className="font-mono font-semibold text-red-700 inline-flex items-center gap-1 whitespace-nowrap">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  ACTIVE (MANUAL RELEASE REQ)
                </span>
              ) : (
                <span className="font-mono font-semibold text-emerald-700 inline-flex items-center gap-1 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  CLEAR
                </span>
              )}
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 font-medium">
                Arduino UNO R3 ({state.hardware.arduino.comPort})
              </span>
              <ConnectionStatusText
                ok={
                  state.hardware.arduino.connected &&
                  !state.hardware.arduino.heartbeatTimeoutLatched
                }
                okLabel={`Connected (HB ${state.hardware.arduino.heartbeatAgeSec.toFixed(1)}s)`}
                failLabel={
                  state.hardware.arduino.heartbeatTimeoutLatched
                    ? 'HB Timeout >5s'
                    : 'Disconnected'
                }
                isSimulated={isDemo}
              />
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 font-medium">
                GAO 217030 BLE Gateway
              </span>
              <ConnectionStatusText
                ok={state.hardware.gateway.connected}
                okLabel={`Online (${state.hardware.gateway.rssi ?? '—'} dBm)`}
                failLabel="Offline"
                isSimulated={isDemo}
              />
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 font-medium">
                MQTT Broker ({state.hardware.mqttBroker.host}:{state.hardware.mqttBroker.port})
              </span>
              <ConnectionStatusText
                ok={state.hardware.mqttBroker.connected}
                okLabel="Connected (Auth)"
                failLabel="Disconnected"
                isSimulated={isDemo}
              />
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-slate-700 font-medium">
                Sensor Freshness ({activeComponent?.bleSensorMac ?? 'None'})
              </span>
              <span className="font-mono text-slate-700 tabular-nums">
                {latestEvent
                  ? `${latestEvent.captureKind === 'RAW_EVENT_WINDOW' ? '800-sample window' : 'Adv-only'} · ${new Date(latestEvent.receivedAt).toLocaleTimeString()}`
                  : 'No data'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('hardware')}
            className="w-full py-2 px-3 rounded-md border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Open Hardware & Serial Monitor
          </button>
        </section>
      </div>

      {/* Chronological Event Timeline */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Station Event Timeline
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('records')}
            className="text-xs font-medium text-blue-700 hover:text-blue-900"
          >
            View All Inspection Records
          </button>
        </div>

        <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
          {state.timeline.slice(0, 14).map((item) => (
            <div
              key={item.id}
              className="py-2.5 flex flex-wrap items-start justify-between gap-3 text-xs"
            >
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-semibold ${
                      item.severity === 'CRITICAL'
                        ? 'text-red-700'
                        : item.severity === 'WARNING'
                        ? 'text-orange-700'
                        : item.severity === 'SUCCESS'
                        ? 'text-emerald-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {item.title}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {item.category}
                  </span>
                </div>
                <p className="text-slate-600">{item.detail}</p>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                {new Date(item.timestamp).toLocaleTimeString()} · {item.dataSource}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
