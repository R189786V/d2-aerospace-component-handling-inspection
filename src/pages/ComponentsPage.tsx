import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Edit3,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { d2Api } from '../api/d2Api';
import {
  ClassificationTag,
  DecisionTag,
} from '../components/StatusText';
import {
  AerospaceComponent,
  D2SystemState,
  InspectionDecision,
} from '../types/d2';

interface ComponentsPageProps {
  state: D2SystemState;
}

export function ComponentsPage({ state }: ComponentsPageProps) {
  const [search, setSearch] = useState('');
  const [decisionFilter, setDecisionFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'code' | 'date' | 'lastEvent'>('code');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<'REGISTER' | 'EDIT' | null>(null);
  const [editingComp, setEditingComp] = useState<AerospaceComponent | null>(null);

  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSerial, setFormSerial] = useState('');
  const [formCategory, setFormCategory] = useState('Avionics Module (Foam-Lined)');
  const [formMac, setFormMac] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const [resetNotes, setResetNotes] = useState('');
  const [detailMsg, setDetailMsg] = useState<string | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(state.components.map((c) => c.category))),
    [state.components]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.components.filter((c) => {
      if (
        q &&
        !c.componentCode.toLowerCase().includes(q) &&
        !c.name.toLowerCase().includes(q) &&
        !c.serialNumber.toLowerCase().includes(q) &&
        !(c.bleSensorMac ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      if (decisionFilter !== 'ALL' && c.currentDecision !== decisionFilter) {
        return false;
      }
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'code') return a.componentCode.localeCompare(b.componentCode);
      if (sortBy === 'date')
        return b.registrationDate.localeCompare(a.registrationDate);
      return (b.lastHandlingEventAt ?? '').localeCompare(
        a.lastHandlingEventAt ?? ''
      );
    });
    return list;
  }, [state.components, search, decisionFilter, categoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openRegister = () => {
    setModalMode('REGISTER');
    setEditingComp(null);
    setFormCode('');
    setFormName('');
    setFormSerial('');
    setFormCategory('Avionics Module (Foam-Lined)');
    setFormMac('');
    setFormNotes('');
    setFormError(null);
  };

  const openEdit = (comp: AerospaceComponent) => {
    setModalMode('EDIT');
    setEditingComp(comp);
    setFormCode(comp.componentCode);
    setFormName(comp.name);
    setFormSerial(comp.serialNumber);
    setFormCategory(comp.category);
    setFormMac(comp.bleSensorMac ?? '');
    setFormNotes(comp.notes);
    setFormError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (modalMode === 'REGISTER') {
        await d2Api.registerComponent({
          componentCode: formCode,
          name: formName,
          serialNumber: formSerial,
          category: formCategory,
          bleSensorMac: formMac,
          notes: formNotes,
        });
      } else if (modalMode === 'EDIT' && editingComp) {
        await d2Api.updateComponent(editingComp.id, {
          name: formName,
          serialNumber: formSerial,
          category: formCategory,
          bleSensorMac: formMac,
          notes: formNotes,
        });
      }
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const selectedComp = selectedId
    ? state.components.find((c) => c.id === selectedId) ?? null
    : null;

  if (selectedComp) {
    const bleDev = state.bleDevices.find(
      (d) => d.id === selectedComp.bleDeviceId
    );
    const compSessions = state.sessions.filter(
      (s) => s.componentId === selectedComp.id
    );
    const compRecords = state.records.filter(
      (r) => r.componentId === selectedComp.id
    );
    const compTimeline = state.timeline.filter(
      (t) => t.componentId === selectedComp.id
    );
    const compVisuals = state.visualInspections.filter(
      (v) => v.componentId === selectedComp.id
    );
    const compCommands = state.commands.filter(
      (c) => c.componentId === selectedComp.id
    );
    const activeCompSess = compSessions.find((s) => s.status !== 'CLOSED_RESET');

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setDetailMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Register
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 font-mono">
                {selectedComp.componentCode}
              </h1>
              <p className="text-xs text-slate-500">{selectedComp.name}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEdit(selectedComp)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Details / Sensor
            </button>
            <button
              type="button"
              onClick={async () => {
                const s = await d2Api.startNewSession(selectedComp.id);
                setDetailMsg(
                  `Started new handling session ${s.id}. Previous inspection records preserved.`
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800"
            >
              Start New Handling Session
            </button>
          </div>
        </div>

        {detailMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-2.5 rounded-lg">
            {detailMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Component & Assigned BLE Node
            </h2>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Serial Number</dt>
                <dd className="font-mono text-slate-900">{selectedComp.serialNumber}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Category</dt>
                <dd className="text-slate-900">{selectedComp.category}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Current Decision</dt>
                <dd>
                  <DecisionTag decision={selectedComp.currentDecision} />
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">BLE Sensor MAC</dt>
                <dd className="font-mono text-slate-900">
                  {selectedComp.bleSensorMac ?? 'UNASSIGNED'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Sensor Model</dt>
                <dd className="text-slate-800">{bleDev?.model ?? '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Capability State</dt>
                <dd className="font-mono text-slate-700">
                  {bleDev?.capabilityStatus ?? '—'}
                </dd>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <dt className="text-slate-500 mb-1">Engineering Notes</dt>
                <dd className="text-slate-700">{selectedComp.notes || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Handling Sessions & Reset History (Append-Only)
            </h2>
            {activeCompSess?.inspectionLatch && (
              <div className="bg-orange-50 border border-orange-200 rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold text-orange-900">
                  Active Session {activeCompSess.id} has INSPECTION_REQUIRED Latch
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={resetNotes}
                    onChange={(e) => setResetNotes(e.target.value)}
                    placeholder="Mandatory operator review notes to clear latch..."
                    className="flex-1 min-w-[200px] text-xs bg-white border border-orange-300 rounded px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const next = await d2Api.resetSession(
                          activeCompSess.id,
                          resetNotes
                        );
                        setResetNotes('');
                        setDetailMsg(
                          `Session ${activeCompSess.id} reset; opened ${next.id}.`
                        );
                      } catch (err) {
                        setDetailMsg(
                          err instanceof Error ? err.message : 'Reset failed'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Manual Reset
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Session ID</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 pr-3 font-medium">Classification</th>
                    <th className="py-2 pr-3 font-medium">Decision</th>
                    <th className="py-2 pr-3 font-medium">Reset Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {compSessions.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 pr-3 font-mono font-medium text-slate-900">
                        {s.id}
                      </td>
                      <td className="py-2 pr-3 font-mono">{s.status}</td>
                      <td className="py-2 pr-3">
                        <ClassificationTag cls={s.latestClassification} />
                      </td>
                      <td className="py-2 pr-3">
                        <DecisionTag decision={s.currentDecision} />
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {s.resetNotes
                          ? `${s.resetNotes} (by ${s.resetByOperator})`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                  {compSessions.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-4 text-slate-500">
                        No sessions recorded yet for this component.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Inspection Records & AI Evaluations ({compRecords.length})
            </h2>
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
              {compRecords.map((r) => (
                <div key={r.recordId} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {r.recordId} · {r.sessionId}
                    </span>
                    <DecisionTag decision={r.decision} />
                  </div>
                  <div className="text-slate-600">
                    {r.handlingClassification} (score {r.classificationScore.toFixed(2)}) · {r.eventDataQuality}
                  </div>
                  <div className="text-slate-500">{r.decisionReason}</div>
                </div>
              ))}
              {compRecords.length === 0 && (
                <p className="text-slate-500 py-3">No inspection records yet.</p>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Visual Inspections ({compVisuals.length}) & Controller Commands ({compCommands.length})
            </h2>
            {compVisuals.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {compVisuals.map((v) => (
                  <div
                    key={v.id}
                    className="border border-slate-200 rounded p-2 space-y-1.5 text-xs"
                  >
                    <img
                      src={v.imageDataUrl}
                      alt={`Visual inspection ${v.id}`}
                      className="w-full h-24 object-cover rounded bg-slate-100"
                    />
                    <div className="font-mono text-[11px] text-slate-700">
                      {v.reviewStatus}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {v.manualNotes || v.geminiObservations || 'No notes'}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto">
              {compCommands.map((cmd) => (
                <div key={cmd.commandId} className="py-2 flex justify-between gap-2">
                  <span className="font-mono text-slate-800">
                    {cmd.commandType} ({cmd.commandId})
                  </span>
                  <span className="font-mono font-semibold text-slate-700">
                    {cmd.status}
                  </span>
                </div>
              ))}
              {compVisuals.length === 0 && compCommands.length === 0 && (
                <p className="text-slate-500 py-3">
                  No visual evidence or controller commands associated yet.
                </p>
              )}
            </div>
          </section>
        </div>

        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Component Event Timeline ({compTimeline.length})
          </h2>
          <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
            {compTimeline.map((t) => (
              <div key={t.id} className="py-2 flex justify-between gap-3">
                <div>
                  <span className="font-semibold text-slate-900">{t.title}</span>
                  <span className="text-slate-500 ml-2">{t.detail}</span>
                </div>
                <span className="font-mono text-slate-400 whitespace-nowrap">
                  {new Date(t.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Component Register
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Register dummy aerospace components, assign unique KKMCN S5 / KSensor BLE nodes, and inspect historical sessions.
          </p>
        </div>
        <button
          type="button"
          onClick={openRegister}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Register Component
        </button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by Component ID, name, serial, or BLE MAC..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          value={decisionFilter}
          onChange={(e) => {
            setDecisionFilter(e.target.value as InspectionDecision | 'ALL');
            setPage(1);
          }}
          className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Decisions</option>
          <option value="ELIGIBLE">ELIGIBLE</option>
          <option value="INSPECTION_REQUIRED">INSPECTION_REQUIRED</option>
          <option value="REVIEW_REQUIRED">REVIEW_REQUIRED</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="text-xs border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() =>
            setSortBy((s) =>
              s === 'code' ? 'date' : s === 'date' ? 'lastEvent' : 'code'
            )
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          Sort: {sortBy === 'code' ? 'ID' : sortBy === 'date' ? 'Registered' : 'Last Event'}
        </button>
      </div>

      {/* Components Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Component ID</th>
                <th className="px-4 py-3 font-semibold">Description / Serial</th>
                <th className="px-4 py-3 font-semibold">Assigned BLE Sensor</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Decision</th>
                <th className="px-4 py-3 font-semibold">Last Handling Event</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((comp) => (
                <tr key={comp.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {comp.componentCode}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{comp.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {comp.serialNumber} · {comp.category}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-800 whitespace-nowrap">
                    {comp.bleSensorMac ?? (
                      <span className="text-slate-400">UNASSIGNED</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                    {comp.status}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <DecisionTag decision={comp.currentDecision} />
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {comp.lastHandlingEventAt
                      ? new Date(comp.lastHandlingEventAt).toLocaleString()
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => openEdit(comp)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedId(comp.id)}
                      className="text-xs font-medium text-blue-700 hover:text-blue-900"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    No matching components found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 bg-slate-50">
          <span className="font-mono tabular-nums">
            Showing {paged.length} of {filtered.length} components
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
            >
              Previous
            </button>
            <span className="font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Register / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {modalMode === 'REGISTER'
                  ? 'Register Dummy Aerospace Component'
                  : `Edit Component ${editingComp?.componentCode}`}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-900 text-xs px-3 py-2 rounded">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitForm} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Component ID *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={modalMode === 'EDIT'}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="e.g. D2-GYR-004"
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Serial / Reference Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={formSerial}
                    onChange={(e) => setFormSerial(e.target.value)}
                    placeholder="e.g. SN-D2-2026-004"
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Component Name / Description *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Dummy Ring-Laser Gyro Housing"
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Assigned BLE Sensor MAC
                  </label>
                  <input
                    type="text"
                    value={formMac}
                    onChange={(e) => setFormMac(e.target.value)}
                    placeholder="e.g. C4:7C:8D:6A:11:04"
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="px-3 py-1.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-blue-700 text-white font-medium hover:bg-blue-800"
                >
                  {modalMode === 'REGISTER' ? 'Save Component' : 'Update Component'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
