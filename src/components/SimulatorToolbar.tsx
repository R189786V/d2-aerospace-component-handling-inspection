import React, { useState } from 'react';
import { Pause, Play, RotateCcw, Sliders } from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { SIMULATOR_SCENARIOS } from '../services/d2Simulator';
import { SimulatorScenarioId, SimulatorStatus } from '../types/d2';

interface SimulatorToolbarProps {
  simulator: SimulatorStatus;
  operatingMode: 'DEMO' | 'LIVE';
}

export function SimulatorToolbar({
  simulator,
  operatingMode,
}: SimulatorToolbarProps) {
  const [selected, setSelected] = useState<SimulatorScenarioId>(
    simulator.selectedScenario
  );
  const [confirmReset, setConfirmReset] = useState(false);

  const activeScenario =
    SIMULATOR_SCENARIOS.find((s) => s.id === selected) ?? SIMULATOR_SCENARIOS[0];

  if (operatingMode !== 'DEMO') {
    return (
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-700">
          <Sliders className="w-4 h-4 text-teal-700 shrink-0" />
          <span className="font-semibold text-slate-900">
            LIVE MODE Active
          </span>
          <span className="text-slate-400">·</span>
          <span>
            Synthetic simulator disabled. Switch to DEMO MODE in Settings to inject synthetic scenarios.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
            <Sliders className="w-4 h-4 text-blue-700 shrink-0" />
            D2 Event Simulator
          </span>
          <span className="text-[11px] font-mono font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded whitespace-nowrap">
            DEMO / SYNTHETIC
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Events generated: {simulator.tickCount}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="d2-scenario-select" className="sr-only">
            Simulator Scenario
          </label>
          <select
            id="d2-scenario-select"
            value={selected}
            onChange={(e) => setSelected(e.target.value as SimulatorScenarioId)}
            className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-xs"
          >
            {SIMULATOR_SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => d2Api.runScenario(selected)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            Run Scenario
          </button>

          <button
            type="button"
            onClick={() => d2Api.toggleSimulatorPause()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Pause className="w-3.5 h-3.5" />
            {simulator.paused ? 'Resume' : 'Pause'}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Demo
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  await d2Api.resetDemoWorkspace();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 whitespace-nowrap"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2">
        <span>
          <strong className="text-slate-800">Scenario:</strong> {activeScenario.description}
        </span>
        <span className="text-slate-400">·</span>
        <span>
          <strong className="text-slate-800">Expected Policy:</strong>{' '}
          <span className="font-mono">{activeScenario.expectedDecision}</span>
        </span>
        <span className="text-slate-400">·</span>
        <span>
          <strong className="text-slate-800">Simulated Hardware Effect:</strong>{' '}
          {activeScenario.expectedHardwareEffect}
        </span>
      </div>
    </div>
  );
}
