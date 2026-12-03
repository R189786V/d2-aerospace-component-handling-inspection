import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Boxes,
  Cpu,
  FileText,
  LayoutDashboard,
  Menu,
  ScanEye,
  Settings as SettingsIcon,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { D2SystemState, UserRole } from '../types/d2';

export type NavPageId =
  | 'overview'
  | 'components'
  | 'live'
  | 'ai'
  | 'records'
  | 'hardware'
  | 'settings';

interface LayoutShellProps {
  state: D2SystemState;
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'components', label: 'Components', icon: Boxes },
  { id: 'live', label: 'Live Monitoring', icon: Activity },
  { id: 'ai', label: 'AI Inspection', icon: ScanEye },
  { id: 'records', label: 'Inspection Records', icon: FileText },
  { id: 'hardware', label: 'Hardware Monitor', icon: Cpu },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export function LayoutShell({
  state,
  activePage,
  onNavigate,
  children,
}: LayoutShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const criticalAlerts = state.timeline.filter(
    (t) => t.severity === 'CRITICAL' || t.severity === 'WARNING'
  ).slice(0, 8);

  const activeSession = state.sessions.find(
    (s) => s.id === state.activeSessionId
  );

  const hardwareAllNominal =
    state.hardware.gateway.connected &&
    state.hardware.mqttBroker.connected &&
    state.hardware.arduino.connected &&
    !state.hardware.arduino.heartbeatTimeoutLatched &&
    !state.hardware.eStop.active;

  return (
    <div className="min-h-screen flex bg-[#F4F7FA] text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Navy-Blue Collapsible Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B192C] text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold tracking-tight text-white">
              D2 Aerospace
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              Component Handling Inspection
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap text-left ${
                  isActive
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-white/10 text-xs text-slate-300 space-y-1.5">
          <div className="font-medium text-white">
            Engineering Demonstrator
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Not a certified aerospace airworthiness check or proof of physical integrity.
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Consistent Header */}
        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <span className="text-sm font-bold text-slate-900 whitespace-nowrap">
                  D2 Aerospace Handling Station
                </span>
                <span className="text-slate-300 hidden sm:inline">/</span>
                <span className="text-xs font-mono text-slate-600 truncate max-w-[240px]">
                  {state.settings.stationName}
                </span>
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                <span className="font-mono">
                  {state.settings.operatingMode === 'DEMO'
                    ? 'DEMO MODE · SYNTHETIC DATA & SIMULATOR'
                    : 'LIVE MODE · CONFIGURED HARDWARE'}
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    hardwareAllNominal
                      ? 'text-emerald-700 font-medium'
                      : 'text-red-700 font-semibold'
                  }
                >
                  {hardwareAllNominal
                    ? state.settings.operatingMode === 'DEMO'
                      ? 'Simulated Links Nominal'
                      : 'Station Links Connected'
                    : 'Hardware / Comms Fault Active'}
                </span>
                {activeSession?.inspectionLatch && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-orange-700 font-semibold">
                      INSPECTION LATCH ACTIVE
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Role / Operator Switcher */}
            <div className="flex items-center gap-1.5 border border-slate-200 rounded-md px-2.5 py-1.5 bg-slate-50">
              <UserCheck className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              <label htmlFor="d2-role-switch" className="sr-only">
                Active Operator Role
              </label>
              <select
                id="d2-role-switch"
                value={state.currentUser.role}
                onChange={(e) => d2Api.switchRole(e.target.value as UserRole)}
                className="text-xs bg-transparent font-medium text-slate-800 focus:outline-none"
              >
                <option value="OPERATOR">
                  {state.users.find((u) => u.role === 'OPERATOR')?.displayName} (Operator)
                </option>
                <option value="ADMIN">
                  {state.users.find((u) => u.role === 'ADMIN')?.displayName} (Admin)
                </option>
              </select>
            </div>

            {/* Operating Mode Indicator */}
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-mono font-semibold border whitespace-nowrap ${
                state.settings.operatingMode === 'DEMO'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-teal-50 border-teal-300 text-teal-900'
              }`}
            >
              {state.settings.operatingMode} MODE
            </button>

            {/* Notifications / Alerts Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((o) => !o)}
                className="relative p-2 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                aria-label="Toggle station alerts"
              >
                <Bell className="w-4 h-4" />
                {criticalAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-orange-600 text-white text-[10px] font-mono flex items-center justify-center">
                    {criticalAlerts.length}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-orange-600" />
                      Station Alerts & Interlocks
                    </span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {criticalAlerts.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500">
                        No active warnings or interlock faults.
                      </div>
                    ) : (
                      criticalAlerts.map((item) => (
                        <div key={item.id} className="px-4 py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                item.severity === 'CRITICAL'
                                  ? 'text-red-700'
                                  : 'text-orange-700'
                              }`}
                            >
                              {item.title}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {new Date(item.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">{item.detail}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* E-Stop Top Safety Bar when active */}
        {state.hardware.eStop.active && (
          <div className="bg-red-700 text-white px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                EMERGENCY STOP ACTIVE (Pin D5): Servo power interrupted by hardwired relay circuit. Physical manual E-stop release required — software cannot bypass or reset E-stop.
              </span>
            </div>
            <span className="font-mono">ACTUATION INHIBITED</span>
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {children}
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-slate-200 bg-white px-4 lg:px-6 py-3 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            D2 Aerospace Component Handling Inspection · Engineering Demonstrator Only
          </span>
          <span className="font-mono">
            Pipeline: BLE/Sim → Validation → Features → Random Forest → Deterministic Policy → UNO USB Serial
          </span>
        </footer>
      </div>
    </div>
  );
}
