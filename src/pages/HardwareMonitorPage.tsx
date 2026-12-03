import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Unlock,
  XCircle,
} from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { SimulatorToolbar } from '../components/SimulatorToolbar';
import {
  ConnectionStatusText,
  DataSourceNotice,
  SafetyWarningBanner,
} from '../components/StatusText';
import { D2SystemState } from '../types/d2';

interface HardwareMonitorPageProps {
  state: D2SystemState;
}

export function HardwareMonitorPage({ state }: HardwareMonitorPageProps) {
  const [cmdResult, setCmdResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [resetNotes, setResetNotes] = useState('');

  const { hardware } = state;
  const isDemo = state.settings.operatingMode === 'DEMO';
  const activeBle =
    state.bleDevices.find((d) => d.assignedComponentId === state.activeComponentId) ??
    state.bleDevices[0];
  const activeSession = state.sessions.find(
    (s) => s.id === state.activeSessionId
  );

  const runTrayOpen = async () => {
    const cmd = await d2Api.sendControllerCommand(
      'OPEN_INSPECTION_TRAY',
      'OPEN',
      'Operator requested inspection tray opening from Hardware Monitor'
    );
    setCmdResult({
      ok: cmd.status === 'DONE',
      message:
        cmd.status === 'DONE'
          ? `Command ${cmd.commandId} completed (SW1 tray-OPEN confirmed${isDemo ? ' [DEMO / SYNTHETIC]' : ''}).`
          : cmd.errorMessage ?? `Command ${cmd.commandId} ended with status ${cmd.status}.`,
    });
  };

  const runReleaseGate = async (target: 'OPEN' | 'CLOSED') => {
    const cmd = await d2Api.sendControllerCommand(
      'SET_RELEASE_GATE',
      target,
      `Operator requested release gate ${target}`
    );
    setCmdResult({
      ok: cmd.status !== 'REJECTED' && cmd.status !== 'FAILED',
      message:
        cmd.status === 'REJECTED'
          ? cmd.errorMessage ?? 'Command rejected by safety gate.'
          : target === 'CLOSED'
          ? `Command ${cmd.commandId} completed: SW2 confirmed release gate CLOSED.`
          : `Command ${cmd.commandId} acknowledged (${cmd.status}). Note: hardware has no gate-OPEN switch; physical OPEN state remains UNCONFIRMED.`,
    });
  };

  const handleManualReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    try {
      const next = await d2Api.resetSession(activeSession.id, resetNotes);
      setResetNotes('');
      setCmdResult({
        ok: true,
        message: `Manual reset completed. Latch cleared and session ${next.id} initialized.`,
      });
    } catch (err) {
      setCmdResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Manual reset blocked.',
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Hardware & Communications Monitor
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Actual D2 hardware topology: KKMCN S5 BLE node, GAO 217030 gateway, MQTT broker (61613), Arduino UNO R3 (USB serial), 2x MG996R servos, SW1/SW2 switches, and hardwired E-stop.
          </p>
        </div>
        <DataSourceNotice source={hardware.dataSource} />
      </div>

      <SimulatorToolbar
        simulator={state.simulator}
        operatingMode={state.settings.operatingMode}
      />

      {isDemo && (
        <SafetyWarningBanner
          title="Simulated Hardware Notice"
          message="All device links, switch confirmations, and servo movements below are DEMO / SYNTHETIC simulations. No physical MG996R servo or relay has moved."
          tone="info"
        />
      )}

      {hardware.arduino.heartbeatTimeoutLatched && (
        <SafetyWarningBanner
          title="D2 5-Second Heartbeat-Age Fault Latched"
          message={`Arduino UNO heartbeat age (${hardware.arduino.heartbeatAgeSec.toFixed(1)}s) exceeded 5.0s. New actuation commands are blocked and release inhibit is retained. Recovery does NOT auto-restart actuator movement — execute Manual Reset after verifying comms.`}
          tone="critical"
        />
      )}

      {cmdResult && (
        <div
          className={`border rounded-lg px-4 py-3 text-xs flex items-center justify-between gap-3 ${
            cmdResult.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{cmdResult.message}</span>
          <button
            type="button"
            onClick={() => setCmdResult(null)}
            className="underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Row 1: BLE Sensor, GAO 217030, MQTT Broker */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              BLE Accelerometer
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              KKMCN S5 / KSensor
            </span>
          </div>
          <dl className="space-y-2">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Sensor Identity</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {activeBle?.sensorMac ?? '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Assigned Component</dt>
              <dd className="font-mono text-slate-900">
                {state.components.find((c) => c.id === activeBle?.assignedComponentId)
                  ?.componentCode ?? 'UNASSIGNED'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Last Advertisement</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {activeBle?.lastAdvertisementAt
                  ? new Date(activeBle.lastAdvertisementAt).toLocaleTimeString()
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Last Raw Event</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {activeBle?.lastRawEventAt
                  ? new Date(activeBle.lastRawEventAt).toLocaleTimeString()
                  : 'None'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Clipping Status</dt>
              <dd
                className={`font-mono font-semibold ${
                  activeBle?.clippingFlag ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {activeBle?.clippingFlag ? 'CLIPPED (>=7.8g)' : 'NOMINAL'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Verified Sample Rate</dt>
              <dd className="font-mono text-slate-800">
                {activeBle?.verifiedSampleRateHz
                  ? `${activeBle.verifiedSampleRateHz} Hz (Demo)`
                  : 'UNVERIFIED / ADV ONLY'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              GAO 217030 BLE Gateway
            </h2>
            <ConnectionStatusText
              ok={hardware.gateway.connected}
              okLabel="Online"
              failLabel="Offline"
              isSimulated={isDemo}
            />
          </div>
          <dl className="space-y-2">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Gateway Client ID</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {hardware.gateway.id}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">MQTT Link State</dt>
              <dd className="font-mono text-slate-800">
                {hardware.gateway.mqttConnected ? 'PUBLISHED_OK' : 'DISCONNECTED'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Last Advertisement</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {hardware.gateway.lastAdvertisementAt
                  ? new Date(hardware.gateway.lastAdvertisementAt).toLocaleTimeString()
                  : '—'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Current RSSI</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {hardware.gateway.rssi !== null
                  ? `${hardware.gateway.rssi} dBm`
                  : '—'}
              </dd>
            </div>
            <div className="pt-1 text-[11px] text-slate-500">
              Role: Scans BLE advertisements & forwards JSON to MQTT. Never controls servos.
            </div>
          </dl>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              MQTT Broker (Local AI PC)
            </h2>
            <ConnectionStatusText
              ok={hardware.mqttBroker.connected}
              okLabel="Verified"
              failLabel="Disconnected"
              isSimulated={isDemo}
            />
          </div>
          <dl className="space-y-2">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Host : Port</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {hardware.mqttBroker.host}:{hardware.mqttBroker.port}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Auth / Anonymous</dt>
              <dd className="font-mono text-slate-800">
                {hardware.mqttBroker.authenticated ? 'Authenticated' : 'Unauth'} · Anon Disabled
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Rx / Tx Counters</dt>
              <dd className="font-mono tabular-nums text-slate-900">
                {hardware.mqttBroker.receivedCount} Rx / {hardware.mqttBroker.publishedCount} Tx
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Subscriptions</dt>
              <dd className="font-mono text-[11px] text-slate-700 text-right">
                {hardware.mqttBroker.subscriptions.join(', ')}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Last Message</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {hardware.mqttBroker.lastReceivedAt
                  ? new Date(hardware.mqttBroker.lastReceivedAt).toLocaleTimeString()
                  : '—'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Row 2: Arduino UNO R3, Servos, Switches & E-Stop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-blue-700" />
              Arduino UNO R3 Controller
            </h2>
            <ConnectionStatusText
              ok={hardware.arduino.connected}
              okLabel={hardware.arduino.comPort}
              failLabel="USB Offline"
              isSimulated={isDemo}
            />
          </div>

          <dl className="space-y-2">
            <div className="flex justify-between">
              <dt className="text-slate-500">Firmware & Speed</dt>
              <dd className="font-mono text-slate-900">
                {hardware.arduino.firmwareVersion} · {hardware.arduino.baudRate} baud
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Heartbeat Age (5.0s limit)</dt>
              <dd
                className={`font-mono tabular-nums font-semibold ${
                  hardware.arduino.heartbeatAgeSec > 5.0 ||
                  hardware.arduino.heartbeatTimeoutLatched
                    ? 'text-red-700'
                    : 'text-emerald-700'
                }`}
              >
                {hardware.arduino.heartbeatAgeSec.toFixed(1)}s{' '}
                {hardware.arduino.heartbeatTimeoutLatched ? '(FAULT LATCHED)' : '(OK)'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Controller Fault State</dt>
              <dd className="font-mono text-red-700 font-semibold">
                {hardware.arduino.faultState ?? 'NONE'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-1">Last Controller JSON</dt>
              <dd className="font-mono text-[11px] bg-slate-100 rounded p-2 break-all text-slate-800">
                {hardware.arduino.lastMessage ?? '—'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-slate-100 pt-3">
            <div className="font-semibold text-slate-800 mb-2">
              D2 Engineering Pin Assignment (Servos powered via external regulated rail)
            </div>
            <div className="grid grid-cols-1 gap-1 text-[11px] font-mono">
              {hardware.arduino.pinMapping.map((p) => (
                <div
                  key={p.pin}
                  className="flex items-center justify-between py-1 border-b border-slate-100 last:border-none"
                >
                  <span className="font-semibold text-blue-800 w-12">{p.pin}</span>
                  <span className="text-slate-600 flex-1">{p.role}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="lg:col-span-7 space-y-5">
          {/* Two MG996R Servos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Inspection Tray Servo (D9)
                </h2>
                <span className="font-mono text-[11px] text-slate-500">MG996R</span>
              </div>
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Servo State</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {hardware.trayServo.state}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Last Command ID</dt>
                  <dd className="font-mono text-slate-800">
                    {hardware.trayServo.lastCommandId ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">ACK State</dt>
                  <dd className="font-mono text-slate-800">
                    {hardware.trayServo.ackState}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">SW1 Tray OPEN (D2)</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      hardware.switches.sw1TrayOpenConfirmed
                        ? 'text-orange-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {hardware.switches.sw1TrayOpenConfirmed
                      ? 'CONFIRMED OPEN'
                      : 'NOT CONFIRMED'}
                  </dd>
                </div>
                {hardware.trayServo.timeoutOrFault && (
                  <div className="text-red-700 font-medium pt-1">
                    Fault: {hardware.trayServo.timeoutOrFault}
                  </div>
                )}
              </dl>
              <button
                type="button"
                onClick={runTrayOpen}
                className="w-full py-2 px-3 rounded-md bg-orange-600 text-white font-medium hover:bg-orange-700 transition-colors"
              >
                Command: OPEN_INSPECTION_TRAY
              </button>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Release Gate Servo (D10)
                </h2>
                <span className="font-mono text-[11px] text-slate-500">MG996R</span>
              </div>
              <dl className="space-y-1.5">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Servo State</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {hardware.releaseGateServo.state}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Last Command ID</dt>
                  <dd className="font-mono text-slate-800">
                    {hardware.releaseGateServo.lastCommandId ?? '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">SW2 Gate CLOSED (D3)</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      hardware.switches.sw2GateClosedConfirmed
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {hardware.switches.sw2GateClosedConfirmed
                      ? 'CONFIRMED CLOSED'
                      : 'UNCONFIRMED (No OPEN switch)'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Release Inhibit</dt>
                  <dd
                    className={`font-mono font-semibold ${
                      hardware.releaseGateServo.releaseInhibited ||
                      activeSession?.inspectionLatch
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {hardware.releaseGateServo.releaseInhibited ||
                    activeSession?.inspectionLatch
                      ? 'INHIBITED'
                      : 'PERMITTED IF ELIGIBLE'}
                  </dd>
                </div>
              </dl>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => runReleaseGate('CLOSED')}
                  className="py-2 px-2 rounded-md border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50 inline-flex items-center justify-center gap-1"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Set CLOSED
                </button>
                <button
                  type="button"
                  onClick={() => runReleaseGate('OPEN')}
                  className="py-2 px-2 rounded-md bg-blue-700 text-white font-medium hover:bg-blue-800 inline-flex items-center justify-center gap-1"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Request OPEN
                </button>
              </div>
            </section>
          </div>

          {/* Position Switches + Emergency Stop */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5 text-xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Position Switches (Independent)
              </h2>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span className="font-medium text-slate-800">SW1: Tray OPEN (D2)</span>
                <span
                  className={`font-mono font-semibold ${
                    hardware.switches.sw1TrayOpenConfirmed
                      ? 'text-orange-700'
                      : 'text-slate-500'
                  }`}
                >
                  {hardware.switches.sw1TrayOpenConfirmed
                    ? 'ACTIVE (OPEN CONFIRMED)'
                    : 'INACTIVE (NOT CONFIRMED)'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="font-medium text-slate-800">
                  SW2: Gate CLOSED (D3)
                </span>
                <span
                  className={`font-mono font-semibold ${
                    hardware.switches.sw2GateClosedConfirmed
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {hardware.switches.sw2GateClosedConfirmed
                    ? 'ACTIVE (CLOSED CONFIRMED)'
                    : 'INACTIVE (OPEN UNCONFIRMED)'}
                </span>
              </div>
            </section>

            <section
              className={`border rounded-lg p-5 space-y-2 text-xs ${
                hardware.eStop.active
                  ? 'bg-red-50 border-red-300 text-red-950'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Emergency Stop (D5 Aux)</h2>
                {hardware.eStop.active ? (
                  <span className="font-mono font-bold text-red-700 inline-flex items-center gap-1">
                    <XCircle className="w-4 h-4" />
                    E-STOP ACTIVE
                  </span>
                ) : (
                  <span className="font-mono font-semibold text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    CLEAR
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-relaxed">
                {hardware.eStop.hardwiredNotice}
              </p>
              {hardware.eStop.faultText && (
                <p className="font-mono text-[11px] text-red-800 font-semibold">
                  {hardware.eStop.faultText}
                </p>
              )}
            </section>
          </div>

          {/* Manual Reset Workflow (Separate from E-stop) */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Operator Manual Reset Workflow (Separate from E-Stop)
              </h2>
              <span className="font-mono text-[11px] text-slate-500">
                Pin D4 / Operator Review
              </span>
            </div>
            <form onSubmit={handleManualReset} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={resetNotes}
                onChange={(e) => setResetNotes(e.target.value)}
                placeholder="Enter operator inspection & fault verification notes..."
                className="flex-1 min-w-[220px] border border-slate-300 rounded px-2.5 py-1.5"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 text-white font-medium hover:bg-slate-800 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Latch & Open New Session
              </button>
            </form>
          </section>
        </div>
      </div>

      {/* Command Lifecycle & USB Serial JSON Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Controller Command Lifecycle Log ({state.commands.length})
          </h2>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Command ID</th>
                  <th className="px-3 py-2 font-semibold">Command</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.commands.map((cmd) => (
                  <tr key={cmd.commandId}>
                    <td className="px-3 py-2 font-mono text-slate-900 whitespace-nowrap">
                      {cmd.commandId}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">
                      {cmd.commandType} ({cmd.targetState})
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                      <span
                        className={
                          cmd.status === 'DONE'
                            ? 'text-emerald-700'
                            : cmd.status === 'REJECTED' ||
                              cmd.status === 'TIMEOUT' ||
                              cmd.status === 'FAILED'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }
                      >
                        {cmd.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {cmd.errorMessage ?? cmd.reason}
                    </td>
                  </tr>
                ))}
                {state.commands.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                      No controller commands issued yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-700" />
              USB Serial Newline-Delimited JSON Stream
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              {isDemo ? 'DEMO / SYNTHETIC' : hardware.arduino.comPort}
            </span>
          </div>
          <div className="bg-slate-900 text-slate-100 rounded-md p-3 max-h-64 overflow-y-auto space-y-1.5 font-mono text-[11px]">
            {state.serialLogs.map((log) => (
              <div key={log.id} className="flex gap-2">
                <span className="text-slate-400 shrink-0">
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
                <span
                  className={`shrink-0 font-semibold ${
                    log.direction === 'TX'
                      ? 'text-blue-300'
                      : log.category === 'FAULT'
                      ? 'text-red-400'
                      : 'text-emerald-300'
                  }`}
                >
                  [{log.direction}·{log.category}]
                </span>
                <span className="break-all text-slate-200">
                  {JSON.stringify(log.payload)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
