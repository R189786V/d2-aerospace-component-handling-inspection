import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Search,
} from 'lucide-react';
import { d2Api } from '../api/d2Api';
import { AccelerationChart } from '../components/AccelerationChart';
import {
  ClassificationTag,
  DataSourceNotice,
  DecisionTag,
} from '../components/StatusText';
import { D2SystemState, InspectionRecord } from '../types/d2';

interface InspectionRecordsPageProps {
  state: D2SystemState;
}

export function InspectionRecordsPage({ state }: InspectionRecordsPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [decisionFilter, setDecisionFilter] = useState('ALL');
  const [operatorFilter, setOperatorFilter] = useState('ALL');
  const [hardwareFilter, setHardwareFilter] = useState('ALL');

  const [detailRecord, setDetailRecord] = useState<InspectionRecord | null>(null);
  const [annotationText, setAnnotationText] = useState('');
  const [annotationFeedback, setAnnotationFeedback] = useState<string | null>(null);

  const operators = useMemo(
    () => Array.from(new Set(state.records.map((r) => r.operatorIdentity))),
    [state.records]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.records.filter((r) => {
      if (
        q &&
        !r.recordId.toLowerCase().includes(q) &&
        !r.componentCode.toLowerCase().includes(q) &&
        !r.sessionId.toLowerCase().includes(q) &&
        !r.bleSensorIdentity.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (dateFilter && !r.eventTimestamp.startsWith(dateFilter)) {
        return false;
      }
      if (classFilter !== 'ALL' && r.handlingClassification !== classFilter) {
        return false;
      }
      if (decisionFilter !== 'ALL' && r.decision !== decisionFilter) {
        return false;
      }
      if (operatorFilter !== 'ALL' && r.operatorIdentity !== operatorFilter) {
        return false;
      }
      if (hardwareFilter === 'ESTOP' && r.eStopState !== 'ACTIVE_HARDWIRED_STOP') {
        return false;
      }
      if (hardwareFilter === 'TRAY_CMD' && !r.trayCommand) {
        return false;
      }
      return true;
    });
  }, [
    state.records,
    searchQuery,
    dateFilter,
    classFilter,
    decisionFilter,
    operatorFilter,
    hardwareFilter,
  ]);

  const handleExportCsv = () => {
    const csv = d2Api.exportRecordsCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `d2-inspection-records-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.text('D2 Aerospace Component Handling Inspection — Records Report', 40, 40);
    doc.setFontSize(9);
    doc.text(
      `Station: ${state.settings.stationName} | Mode: ${state.settings.operatingMode} | Generated: ${new Date().toISOString()} | Records: ${filtered.length}`,
      40,
      58
    );
    doc.text(
      'Engineering Demonstrator Report — Not a certified aerospace airworthiness assessment.',
      40,
      72
    );

    let y = 98;
    doc.setFont('helvetica', 'bold');
    doc.text('Record ID', 40, y);
    doc.text('Component', 135, y);
    doc.text('Session', 215, y);
    doc.text('Class (Score)', 295, y);
    doc.text('Decision', 430, y);
    doc.text('Quality', 550, y);
    doc.text('Source', 660, y);
    doc.text('Timestamp', 715, y);
    y += 14;
    doc.setFont('helvetica', 'normal');

    for (const rec of filtered) {
      if (y > 540) {
        doc.addPage();
        y = 45;
      }
      doc.text(rec.recordId, 40, y);
      doc.text(rec.componentCode, 135, y);
      doc.text(rec.sessionId, 215, y);
      doc.text(
        `${rec.handlingClassification} (${rec.classificationScore.toFixed(2)})`,
        295,
        y
      );
      doc.text(rec.decision, 430, y);
      doc.text(rec.eventDataQuality, 550, y);
      doc.text(rec.dataSource, 660, y);
      doc.text(rec.eventTimestamp.slice(0, 19), 715, y);
      y += 14;
    }

    doc.save(`d2-inspection-records-${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleAddAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailRecord) return;
    try {
      d2Api.appendRecordAnnotation(detailRecord.recordId, annotationText);
      setAnnotationText('');
      setAnnotationFeedback(
        'Append-only audit annotation recorded without altering original evidence.'
      );
    } catch (err) {
      setAnnotationFeedback(
        err instanceof Error ? err.message : 'Failed to append annotation'
      );
    }
  };

  const detailEvent = detailRecord
    ? state.events.find((e) => e.id === detailRecord.eventId) ?? null
    : null;
  const detailVisuals = detailRecord
    ? state.visualInspections.filter(
        (v) =>
          detailRecord.visualInspectionIds.includes(v.id) ||
          v.sessionId === detailRecord.sessionId
      )
    : [];
  const detailAudit = detailRecord
    ? state.auditLogs.filter(
        (a) =>
          a.entityId === detailRecord.recordId ||
          a.entityId === detailRecord.sessionId
      )
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Inspection Records & Audit History
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only inspection evidence log linking sensor data, AI decisions, controller commands, physical switches, and visual reviews.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search component, record, or session ID..."
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter by date"
          className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
        />

        <select
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Handling Classes</option>
          <option value="NORMAL_HANDLING">NORMAL_HANDLING</option>
          <option value="IMPACT">IMPACT</option>
          <option value="REPEATED_ROUGH_HANDLING">REPEATED_ROUGH_HANDLING</option>
          <option value="INVALID_INPUT">INVALID_INPUT</option>
        </select>

        <select
          value={decisionFilter}
          onChange={(e) => setDecisionFilter(e.target.value)}
          className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
        >
          <option value="ALL">All Decisions</option>
          <option value="ELIGIBLE">ELIGIBLE</option>
          <option value="INSPECTION_REQUIRED">INSPECTION_REQUIRED</option>
          <option value="REVIEW_REQUIRED">REVIEW_REQUIRED</option>
        </select>

        <div className="flex gap-2">
          <select
            value={operatorFilter}
            onChange={(e) => setOperatorFilter(e.target.value)}
            className="flex-1 min-w-0 border border-slate-300 rounded-md px-2 py-1.5 bg-white"
          >
            <option value="ALL">All Operators</option>
            {operators.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </select>
          <select
            value={hardwareFilter}
            onChange={(e) => setHardwareFilter(e.target.value)}
            className="border border-slate-300 rounded-md px-2 py-1.5 bg-white"
          >
            <option value="ALL">All HW</option>
            <option value="TRAY_CMD">Tray Cmd</option>
            <option value="ESTOP">E-Stop</option>
          </select>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Record ID</th>
                <th className="px-4 py-3 font-semibold">Component / Session</th>
                <th className="px-4 py-3 font-semibold">Classification</th>
                <th className="px-4 py-3 font-semibold">Score</th>
                <th className="px-4 py-3 font-semibold">Decision</th>
                <th className="px-4 py-3 font-semibold">Data Quality</th>
                <th className="px-4 py-3 font-semibold">Tray / Gate</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold text-right">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((rec) => (
                <tr key={rec.recordId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    <div>{rec.recordId}</div>
                    <div className="text-[11px] font-normal text-slate-500">
                      {new Date(rec.createdAt).toLocaleString()}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-mono font-medium text-slate-900">
                      {rec.componentCode}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {rec.sessionId} · {rec.bleSensorIdentity}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <ClassificationTag cls={rec.handlingClassification} />
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {rec.classificationScore.toFixed(2)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <DecisionTag decision={rec.decision} />
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                    {rec.eventDataQuality}
                  </td>
                  <td className="px-4 py-3 text-[11px] font-mono text-slate-600 whitespace-nowrap">
                    <div>{rec.trayCommand ?? 'NO_TRAY_CMD'}</div>
                    <div>{rec.releaseGateState}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <DataSourceNotice source={rec.dataSource} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailRecord(rec);
                        setAnnotationFeedback(null);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    No inspection records match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Detail Modal */}
      {detailRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-mono">
                  {detailRecord.recordId} — Evidence Dossier
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  Append-only record · Created {new Date(detailRecord.createdAt).toLocaleString()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50"
              >
                Close
              </button>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div>
                <dt className="text-slate-500">Component ID</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {detailRecord.componentCode}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">BLE Sensor Identity</dt>
                <dd className="font-mono text-slate-900">
                  {detailRecord.bleSensorIdentity}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Session ID</dt>
                <dd className="font-mono text-slate-900">{detailRecord.sessionId}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Classification & Score</dt>
                <dd className="font-mono text-slate-900">
                  {detailRecord.handlingClassification} ({detailRecord.classificationScore.toFixed(2)})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">AI Model Version</dt>
                <dd className="font-mono text-slate-900">{detailRecord.aiModelVersion}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Policy Decision</dt>
                <dd className="mt-0.5">
                  <DecisionTag decision={detailRecord.decision} />
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-slate-500">Decision Reason</dt>
                <dd className="text-slate-800 mt-0.5">{detailRecord.decisionReason}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Event Data Quality</dt>
                <dd className="font-mono text-slate-900">{detailRecord.eventDataQuality}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Tray Command / ID</dt>
                <dd className="font-mono text-slate-900">
                  {detailRecord.trayCommand ?? 'None'} ({detailRecord.commandId ?? '—'})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Controller ACK</dt>
                <dd className="font-mono text-slate-900">{detailRecord.controllerAck}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Switch Confirmation</dt>
                <dd className="font-mono text-slate-900">
                  {detailRecord.physicalSwitchConfirmation}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Release Gate State</dt>
                <dd className="font-mono text-slate-900">{detailRecord.releaseGateState}</dd>
              </div>
              <div>
                <dt className="text-slate-500">E-Stop State</dt>
                <dd className="font-mono text-slate-900">{detailRecord.eStopState}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Operator Identity</dt>
                <dd className="text-slate-900">{detailRecord.operatorIdentity}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Visual Review Findings</dt>
                <dd className="text-slate-800">{detailRecord.visualReviewFindings}</dd>
              </div>
            </dl>

            {detailEvent && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Associated Acceleration Trace
                </h3>
                <AccelerationChart
                  samples={detailEvent.samples}
                  captureKind={detailEvent.captureKind}
                  dataSource={detailEvent.dataSource}
                  height={200}
                  compact
                />
              </div>
            )}

            {detailVisuals.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Attached Visual Inspection Photographs
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {detailVisuals.map((v) => (
                    <div
                      key={v.id}
                      className="border border-slate-200 rounded p-2.5 text-xs space-y-1.5"
                    >
                      <img
                        src={v.imageDataUrl}
                        alt={v.fileName}
                        className="w-full h-36 object-cover rounded"
                      />
                      <div className="font-mono font-semibold">{v.reviewStatus}</div>
                      <div className="text-slate-600">{v.manualNotes || '—'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Append-Only Audit Correction / Annotation */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Append-Only Audit Trail ({detailAudit.length} linked entries)
              </h3>
              <form onSubmit={handleAddAnnotation} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={annotationText}
                  onChange={(e) => setAnnotationText(e.target.value)}
                  placeholder="Add append-only operator note or administrative correction..."
                  className="flex-1 min-w-[220px] text-xs border border-slate-300 rounded px-2.5 py-1.5"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800 whitespace-nowrap"
                >
                  Append Audit Entry
                </button>
              </form>
              {annotationFeedback && (
                <div className="text-xs text-emerald-700 font-medium">
                  {annotationFeedback}
                </div>
              )}
              <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto text-xs">
                {detailAudit.map((a) => (
                  <div key={a.id} className="py-2 flex justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold text-slate-800">
                        {a.action}
                      </span>{' '}
                      <span className="text-slate-600">by {a.actor}: {a.detail}</span>
                    </div>
                    <span className="font-mono text-slate-400 whitespace-nowrap">
                      {new Date(a.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
