import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { AccelerationChart } from '../components/AccelerationChart';
import { SimulatorToolbar } from '../components/SimulatorToolbar';
import { DataSourceNotice } from '../components/StatusText';
import { D2SystemState } from '../types/d2';

interface LiveMonitoringPageProps {
  state: D2SystemState;
}

export function LiveMonitoringPage({ state }: LiveMonitoringPageProps) {
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(true);
  const [reconnecting, setReconnecting] = useState(false);

  const activeEvent =
    (selectedEventId
      ? state.events.find((e) => e.id === selectedEventId)
      : state.events[0]) ?? state.events[0];

  const isLiveStreaming =
    wsConnected &&
    !state.simulator.paused &&
    state.hardware.gateway.connected &&
    state.hardware.mqttBroker.connected;

  const handleReconnect = () => {
    setReconnecting(true);
    setTimeout(() => {
      setWsConnected(true);
      setReconnecting(false);
    }, 350);
  };

  const qualityChecks = activeEvent
    ? [
        {
          label: 'Complete 2.0s / 800-sample window',
          ok: activeEvent.isCompleteWindow,
          detail: `${activeEvent.actualSamplesPerAxis}/${activeEvent.expectedSamplesPerAxis} samples/axis`,
        },
        {
          label: '0.5s pre-trigger history present',
          ok: activeEvent.hasPreTriggerHistory,
          detail: `${activeEvent.preTriggerSec.toFixed(2)}s pre / ${activeEvent.postTriggerSec.toFixed(2)}s post`,
        },
        {
          label: 'No clipping / rail saturation',
          ok: !activeEvent.clippingDetected,
          detail: activeEvent.clippingDetected ? 'Saturated (>=7.8g)' : 'Within ±8g range',
        },
        {
          label: 'Sequence continuity & no duplicate',
          ok: activeEvent.sequenceValid && !activeEvent.duplicateSequence,
          detail: `${activeEvent.sequenceStart}..${activeEvent.sequenceEnd}`,
        },
        {
          label: 'Valid component identity',
          ok: activeEvent.identityValid,
          detail: activeEvent.componentId ?? 'UNMAPPED MAC',
        },
        {
          label: 'Data freshness (not stale)',
          ok: !activeEvent.staleData,
          detail: new Date(activeEvent.eventTimestamp).toLocaleTimeString(),
        },
        {
          label: 'GAO 217030 & MQTT transport',
          ok: state.hardware.gateway.connected && state.hardware.mqttBroker.connected,
          detail: state.hardware.gateway.connected ? 'Gateway online' : 'Gateway offline',
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Live Sensor & Event Window Monitoring
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Three-axis BLE acceleration waveform (0.5s pre-trigger + 1.5s post-trigger at 400 Hz target) and GAO 217030 data-quality diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 border border-slate-200 bg-white rounded-md px-3 py-1.5 text-xs">
            <Radio
              className={`w-3.5 h-3.5 ${
                isLiveStreaming ? 'text-emerald-600' : 'text-amber-600'
              }`}
            />
            <span className="font-mono">
              {reconnecting
                ? 'RECONNECTING STREAM...'
                : isLiveStreaming
                ? state.settings.operatingMode === 'DEMO'
                  ? 'DEMO STREAM SUBSCRIBED'
                  : 'WS TELEMETRY LIVE'
                : 'DISPLAYED DATA NOT LIVE'}
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              wsConnected ? setWsConnected(false) : handleReconnect()
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {wsConnected ? 'Simulate Drop' : 'Reconnect Stream'}
          </button>
        </div>
      </div>

      <SimulatorToolbar
        simulator={state.simulator}
        operatingMode={state.settings.operatingMode}
      />

      {!isLiveStreaming && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>
            Live stream notice: Telemetry updates are paused or a transport link is offline. Displayed plots show the last captured event buffer and are not live.
          </span>
          {!wsConnected && (
            <button
              type="button"
              onClick={handleReconnect}
              className="px-2.5 py-1 rounded bg-amber-800 text-white text-xs font-medium whitespace-nowrap"
            >
              Reconnect
            </button>
          )}
        </div>
      )}

      {/* Main Acceleration Waveform */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              D2 Event Window Acceleration Trace
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Target: 400 Hz acquisition · 800 samples/axis · 0.5s pre-trigger / 1.5s post-trigger. Advertisement-only packets are never promoted to 400 Hz normal status.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="live-evt-select" className="sr-only">
              Select Event Window
            </label>
            <select
              id="live-evt-select"
              value={activeEvent?.id ?? ''}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="text-xs font-mono border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
            >
              {state.events.map((evt) => (
                <option key={evt.id} value={evt.id}>
                  {new Date(evt.eventTimestamp).toLocaleTimeString()} ·{' '}
                  {evt.sensorMac} · {evt.captureKind}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeEvent ? (
          <>
            <AccelerationChart
              samples={activeEvent.samples}
              captureKind={activeEvent.captureKind}
              dataSource={activeEvent.dataSource}
            />

            {/* Telemetry Metadata Strip */}
            <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">Data Source</dt>
                <dd className="mt-1">
                  <DataSourceNotice source={activeEvent.dataSource} />
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Sensor Identity</dt>
                <dd className="font-mono font-medium text-slate-900 mt-1">
                  {activeEvent.sensorMac}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Gateway / RSSI</dt>
                <dd className="font-mono tabular-nums text-slate-900 mt-1">
                  {activeEvent.gatewayId} · {activeEvent.rssi ?? '—'} dBm
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Sample Rate</dt>
                <dd className="font-mono tabular-nums text-slate-900 mt-1">
                  {activeEvent.sampleRateHz !== null
                    ? `${activeEvent.sampleRateHz} Hz (Reported)`
                    : 'UNVERIFIED (Adv Only)'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Sample Count</dt>
                <dd className="font-mono tabular-nums text-slate-900 mt-1">
                  {activeEvent.actualSamplesPerAxis} /{' '}
                  {activeEvent.expectedSamplesPerAxis}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Event Duration</dt>
                <dd className="font-mono tabular-nums text-slate-900 mt-1">
                  {activeEvent.eventDurationSec.toFixed(2)} s
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <div className="p-8 text-center text-xs text-slate-500">
            No events recorded yet. Run a simulator scenario above.
          </div>
        )}
      </section>

      {/* Data Quality Diagnostics + Raw GAO Payload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Data-Quality & Completeness Indicators
          </h2>
          <div className="divide-y divide-slate-100 text-xs">
            {qualityChecks.map((qc) => (
              <div
                key={qc.label}
                className="py-2 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2">
                  {qc.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0" />
                  )}
                  <span className="font-medium text-slate-800">{qc.label}</span>
                </div>
                <span
                  className={`font-mono ${
                    qc.ok ? 'text-emerald-700' : 'text-orange-700 font-semibold'
                  }`}
                >
                  {qc.detail}
                </span>
              </div>
            ))}
          </div>
          {activeEvent && activeEvent.validationIssues.length > 0 && (
            <div className="bg-orange-50 border border-orange-200 rounded p-3 text-xs text-orange-900 space-y-1">
              <div className="font-semibold">Validation Warnings:</div>
              {activeEvent.validationIssues.map((iss, i) => (
                <div key={i}>· {iss}</div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Retained GAO 217030 MQTT JSON Payload
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              Topic: {state.settings.mqttTopicAdvertisement} (QoS 0)
            </span>
          </div>
          <pre className="bg-slate-900 text-slate-100 rounded-md p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {activeEvent
              ? JSON.stringify(activeEvent.rawGatewayPayload, null, 2)
              : '{}'}
          </pre>
        </section>
      </div>
    </div>
  );
}
