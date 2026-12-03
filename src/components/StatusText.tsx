import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  DataSource,
  HandlingClass,
  InspectionDecision,
} from '../types/d2';

export function DecisionTag({ decision }: { decision: InspectionDecision }) {
  if (decision === 'ELIGIBLE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ELIGIBLE
      </span>
    );
  }
  if (decision === 'INSPECTION_REQUIRED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        INSPECTION_REQUIRED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 whitespace-nowrap">
      <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      REVIEW_REQUIRED
    </span>
  );
}

export function ClassificationTag({
  cls,
}: {
  cls: HandlingClass | 'INVALID_INPUT' | 'UNCLASSIFIED';
}) {
  if (cls === 'NORMAL_HANDLING') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 font-mono whitespace-nowrap">
        NORMAL_HANDLING
      </span>
    );
  }
  if (cls === 'IMPACT') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-700 font-mono whitespace-nowrap">
        IMPACT
      </span>
    );
  }
  if (cls === 'REPEATED_ROUGH_HANDLING') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 font-mono whitespace-nowrap">
        REPEATED_ROUGH_HANDLING
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 font-mono whitespace-nowrap">
      {cls}
    </span>
  );
}

export function ConnectionStatusText({
  ok,
  okLabel = 'Connected',
  failLabel = 'Disconnected',
  isSimulated = false,
}: {
  ok: boolean;
  okLabel?: string;
  failLabel?: string;
  isSimulated?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
        ok ? 'text-emerald-700' : 'text-red-700'
      }`}
    >
      {ok ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>
        {ok ? okLabel : failLabel}
        {isSimulated ? ' (DEMO)' : ''}
      </span>
    </span>
  );
}

export function DataSourceNotice({ source }: { source: DataSource }) {
  if (source === 'DEMO') {
    return (
      <span className="text-[11px] font-mono font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
        DEMO / SYNTHETIC
      </span>
    );
  }
  if (source === 'REPLAY') {
    return (
      <span className="text-[11px] font-mono font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
        REPLAY DATA
      </span>
    );
  }
  return (
    <span className="text-[11px] font-mono font-medium text-teal-800 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded whitespace-nowrap shrink-0">
      LIVE HARDWARE
    </span>
  );
}

export function SafetyWarningBanner({
  title,
  message,
  tone = 'warning',
}: {
  title: string;
  message: string;
  tone?: 'warning' | 'critical' | 'info';
}) {
  const styles =
    tone === 'critical'
      ? 'bg-red-50 border-red-200 text-red-900'
      : tone === 'warning'
      ? 'bg-orange-50 border-orange-200 text-orange-900'
      : 'bg-slate-50 border-slate-200 text-slate-800';

  return (
    <div className={`border rounded-lg px-4 py-3 flex items-start gap-3 ${styles}`}>
      <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
      <div className="text-xs leading-relaxed">
        <span className="font-semibold">{title}: </span>
        <span>{message}</span>
      </div>
    </div>
  );
}
