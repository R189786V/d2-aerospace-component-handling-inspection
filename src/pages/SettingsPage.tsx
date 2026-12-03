import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, TestTube2 } from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { SafetyWarningBanner } from '../components/StatusText';
import { AppSettings, D2SystemState, OperatingMode } from '../types/d2';

interface SettingsPageProps {
  state: D2SystemState;
}

export function SettingsPage({ state }: SettingsPageProps) {
  const [draft, setDraft] = useState<AppSettings>(state.settings);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [testResult, setTestResult] = useState<string | null>(null);

  const isAdmin = state.currentUser.role === 'ADMIN';
  const activeModel =
    state.aiModels.find((m) => m.version === state.activeModelVersion) ??
    state.aiModels[0];

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMsg(null);
    try {
      d2Api.updateSettings(draft);
      setSaveMsg({
        ok: true,
        text: 'Configuration updated and recorded in the immutable audit log.',
      });
    } catch (err) {
      setSaveMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    }
  };

  const handleTest = async (target: 'MQTT' | 'SERIAL') => {
    const res = await d2Api.testConnection(target);
    setTestResult(res.detail);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Station Settings & Configuration
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administrator controls for operating mode (DEMO vs LIVE), GAO 217030 MQTT broker, Arduino UNO USB serial, AI policy thresholds, and camera options.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600">
          Role: <strong className="text-slate-900">{state.currentUser.role}</strong> ({state.currentUser.displayName})
        </div>
      </div>

      {!isAdmin && (
        <SafetyWarningBanner
          title="Administrator Role Required"
          message="You are currently signed in as an Operator. Viewing settings is permitted, but saving configuration or AI policy changes requires switching to Administrator in the top header."
          tone="warning"
        />
      )}

      {saveMsg && (
        <div
          className={`border rounded-lg px-4 py-3 text-xs flex items-center gap-2 ${
            saveMsg.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveMsg.text}</span>
        </div>
      )}

      {testResult && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-800 flex items-center justify-between">
          <span className="font-mono">{testResult}</span>
          <button
            type="button"
            onClick={() => setTestResult(null)}
            className="underline text-slate-600"
          >
            Dismiss
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5 text-xs">
        {/* Application & Operating Mode */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
            Application & Operating Mode
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Station Name
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.stationName}
                onChange={(e) =>
                  setDraft({ ...draft, stationName: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Operating Mode
              </label>
              <select
                disabled={!isAdmin}
                value={draft.operatingMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    operatingMode: e.target.value as OperatingMode,
                  })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-100"
              >
                <option value="DEMO">DEMO MODE (Built-in Synthetic Simulator)</option>
                <option value="LIVE">LIVE MODE (Real MQTT & Arduino Serial)</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Date / Time Format
              </label>
              <select
                disabled={!isAdmin}
                value={draft.dateTimeFormat}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dateTimeFormat: e.target.value as AppSettings['dateTimeFormat'],
                  })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-100"
              >
                <option value="ISO_24H">ISO-8601 / 24-Hour</option>
                <option value="LOCAL_SHORT">Local Station Format</option>
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Record Retention (Days)
              </label>
              <input
                type="number"
                min={7}
                max={3650}
                disabled={!isAdmin}
                value={draft.retentionDays}
                onChange={(e) =>
                  setDraft({ ...draft, retentionDays: Number(e.target.value) })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* MQTT Settings */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              GAO 217030 MQTT Broker Settings
            </h2>
            <button
              type="button"
              onClick={() => handleTest('MQTT')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <TestTube2 className="w-3.5 h-3.5" />
              Test MQTT Connection
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Broker Host
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.mqttHost}
                onChange={(e) => setDraft({ ...draft, mqttHost: e.target.value })}
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Port (D2 Default: 61613)
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                value={draft.mqttPort}
                onChange={(e) =>
                  setDraft({ ...draft, mqttPort: Number(e.target.value) })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Broker Username (Anonymous Disabled)
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.mqttUsername}
                onChange={(e) =>
                  setDraft({ ...draft, mqttUsername: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Advertisement Topic (QoS 0)
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.mqttTopicAdvertisement}
                onChange={(e) =>
                  setDraft({ ...draft, mqttTopicAdvertisement: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Action Response Topic
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.mqttTopicActionResponse}
                onChange={(e) =>
                  setDraft({ ...draft, mqttTopicActionResponse: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Beacon Command Topic (No Servo Cmds)
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.mqttTopicBeaconCommand}
                onChange={(e) =>
                  setDraft({ ...draft, mqttTopicBeaconCommand: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            MQTT broker password is supplied through server environment secrets (D2_MQTT_PASSWORD) and never stored in frontend source code.
          </p>
        </section>

        {/* USB Serial Settings */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Arduino UNO R3 USB Serial Settings
            </h2>
            <button
              type="button"
              onClick={() => handleTest('SERIAL')}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <TestTube2 className="w-3.5 h-3.5" />
              Test Serial Port
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Windows COM / Linux Device Port
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={draft.serialComPort}
                onChange={(e) =>
                  setDraft({ ...draft, serialComPort: e.target.value })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Configured Firmware Baud Rate
              </label>
              <input
                type="number"
                disabled={!isAdmin}
                value={draft.serialBaudRate}
                onChange={(e) =>
                  setDraft({ ...draft, serialBaudRate: Number(e.target.value) })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                PC Heartbeat Interval (sec)
              </label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={3.0}
                disabled={!isAdmin}
                value={draft.heartbeatIntervalSec}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    heartbeatIntervalSec: Number(e.target.value),
                  })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Heartbeat Timeout Limit (sec)
              </label>
              <input
                type="number"
                step="0.5"
                min={2.0}
                max={10.0}
                disabled={!isAdmin}
                value={draft.heartbeatTimeoutSec}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    heartbeatTimeoutSec: Number(e.target.value),
                  })
                }
                className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
              />
            </div>
          </div>
        </section>

        {/* AI & Camera Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              AI Classifier & Policy Thresholds
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  IMPACT / ROUGH Latch Threshold
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0.5}
                  max={0.99}
                  disabled={!isAdmin}
                  value={draft.impactThreshold}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      impactThreshold: Number(e.target.value),
                    })
                  }
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  NORMAL ELIGIBLE Threshold
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0.5}
                  max={0.99}
                  disabled={!isAdmin}
                  value={draft.normalThreshold}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      normalThreshold: Number(e.target.value),
                    })
                  }
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
                />
              </div>
            </div>
            {activeModel && (
              <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded p-3 space-y-1">
                <div>
                  Active Model: {activeModel.version} ({activeModel.status})
                </div>
                <div>
                  Feature Version: {activeModel.featureVersion} · Calibration: {activeModel.calibrationStatus}
                </div>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
              Camera & Visual Inspection Settings
            </h2>
            <div className="space-y-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={draft.geminiVisualEnabled}
                  onChange={(e) =>
                    setDraft({ ...draft, geminiVisualEnabled: e.target.checked })
                  }
                />
                <span>
                  Enable optional server-side Gemini visual observation notes (advisory only)
                </span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={draft.manualReviewFallback}
                  onChange={(e) =>
                    setDraft({ ...draft, manualReviewFallback: e.target.checked })
                  }
                />
                <span>
                  Always permit manual operator review when webcam or Gemini is unavailable
                </span>
              </label>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Visual Evidence Retention (Days)
                </label>
                <input
                  type="number"
                  min={7}
                  max={365}
                  disabled={!isAdmin}
                  value={draft.cameraImageRetentionDays}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      cameraImageRetentionDays: Number(e.target.value),
                    })
                  }
                  className="w-40 border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
                />
              </div>
            </div>
          </section>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!isAdmin}
            className="px-5 py-2 rounded-md bg-blue-700 text-white font-medium hover:bg-blue-800 disabled:opacity-40 transition-colors"
          >
            Save Administrator Configuration
          </button>
        </div>
      </form>

      {/* Configuration & System Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-slate-700" />
          Audit Log ({state.auditLogs.length} entries)
        </h2>
        <div className="overflow-x-auto max-h-64 overflow-y-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">Timestamp</th>
                <th className="px-3 py-2 font-semibold">Actor</th>
                <th className="px-3 py-2 font-semibold">Action</th>
                <th className="px-3 py-2 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.auditLogs.slice(0, 40).map((log) => (
                <tr key={log.id}>
                  <td className="px-3 py-2 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-800">
                    {log.actor} ({log.role})
                  </td>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="px-3 py-2 text-slate-600">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
