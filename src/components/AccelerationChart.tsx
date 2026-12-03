import React, { useMemo, useState } from 'react';
import { AccelerationSample, DataSource } from '../types/d2';
import { DataSourceNotice } from './StatusText';

interface AccelerationChartProps {
  samples: AccelerationSample[];
  captureKind: 'RAW_EVENT_WINDOW' | 'BLE_ADVERTISEMENT_ONLY';
  dataSource: DataSource;
  height?: number;
  compact?: boolean;
}

export function AccelerationChart({
  samples,
  captureKind,
  dataSource,
  height = 280,
  compact = false,
}: AccelerationChartProps) {
  const [showX, setShowX] = useState(true);
  const [showY, setShowY] = useState(true);
  const [showZ, setShowZ] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 860;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const { yMin, yMax, pathX, pathY, pathZ, triggerX } = useMemo(() => {
    let minVal = -2.5;
    let maxVal = 3.5;
    for (const s of samples) {
      if (s.x < minVal) minVal = s.x;
      if (s.y < minVal) minVal = s.y;
      if (s.z < minVal) minVal = s.z;
      if (s.x > maxVal) maxVal = s.x;
      if (s.y > maxVal) maxVal = s.y;
      if (s.z > maxVal) maxVal = s.z;
    }
    const yMinPad = Math.floor(minVal - 0.5);
    const yMaxPad = Math.ceil(maxVal + 0.5);

    const tMin = -0.5;
    const tMax = 1.5;
    const toX = (t: number) =>
      padL + ((t - tMin) / (tMax - tMin)) * plotW;
    const toY = (v: number) =>
      padT + ((yMaxPad - v) / (yMaxPad - yMinPad)) * plotH;

    // Downsample visually to ~260 points if needed while keeping peaks
    const step = samples.length > 300 ? Math.ceil(samples.length / 300) : 1;
    const ptsX: string[] = [];
    const ptsY: string[] = [];
    const ptsZ: string[] = [];

    for (let i = 0; i < samples.length; i += step) {
      let pick = samples[i];
      if (step > 1) {
        let bestMag = 0;
        for (let j = i; j < Math.min(i + step, samples.length); j++) {
          const m = Math.abs(samples[j].x) + Math.abs(samples[j].y) + Math.abs(samples[j].z - 1);
          if (m >= bestMag) {
            bestMag = m;
            pick = samples[j];
          }
        }
      }
      const cx = toX(pick.tSec).toFixed(1);
      ptsX.push(`${ptsX.length === 0 ? 'M' : 'L'}${cx},${toY(pick.x).toFixed(1)}`);
      ptsY.push(`${ptsY.length === 0 ? 'M' : 'L'}${cx},${toY(pick.y).toFixed(1)}`);
      ptsZ.push(`${ptsZ.length === 0 ? 'M' : 'L'}${cx},${toY(pick.z).toFixed(1)}`);
    }

    return {
      yMin: yMinPad,
      yMax: yMaxPad,
      pathX: ptsX.join(' '),
      pathY: ptsY.join(' '),
      pathZ: ptsZ.join(' '),
      triggerX: toX(0),
    };
  }, [samples, plotW, plotH]);

  const hoverSample =
    hoverIdx !== null && samples[hoverIdx] ? samples[hoverIdx] : null;
  const hoverXPos = hoverSample
    ? padL + ((hoverSample.tSec + 0.5) / 2.0) * plotW
    : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (samples.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const t = ((relX - padL) / plotW) * 2.0 - 0.5;
    if (t < -0.5 || t > 1.5) {
      setHoverIdx(null);
      return;
    }
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const d = Math.abs(samples[i].tSec - t);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    setHoverIdx(best);
  };

  if (samples.length === 0) {
    return (
      <div className="border border-slate-200 rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-600">
        No acceleration samples available in this event payload.
      </div>
    );
  }

  const yTicks = [yMin, Math.round((yMin + yMax) / 2), 1, 0, yMax].filter(
    (v, idx, arr) => arr.indexOf(v) === idx && v >= yMin && v <= yMax
  );
  const tTicks = [-0.5, 0, 0.5, 1.0, 1.5];

  return (
    <div className="space-y-3">
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <DataSourceNotice source={dataSource} />
            <span className="text-xs text-slate-600 font-mono tabular-nums">
              {captureKind === 'RAW_EVENT_WINDOW'
                ? `Window: 2.0s (-0.5s pre / +1.5s post) · ${samples.length} samples/axis`
                : `Advertisement-only trace (${samples.length} partial samples · Incomplete window)`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowX((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                showX
                  ? 'bg-blue-50 border-blue-300 text-blue-800'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              X-axis
            </button>
            <button
              type="button"
              onClick={() => setShowY((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                showY
                  ? 'bg-teal-50 border-teal-300 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              Y-axis
            </button>
            <button
              type="button"
              onClick={() => setShowZ((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors whitespace-nowrap ${
                showZ
                  ? 'bg-orange-50 border-orange-300 text-orange-800'
                  : 'bg-white border-slate-200 text-slate-400'
              }`}
            >
              Z-axis
            </button>
          </div>
        </div>
      )}

      <div className="relative border border-slate-200 rounded-lg bg-white overflow-hidden">
        {hoverSample && !compact && (
          <div className="absolute top-2 right-3 z-10 bg-slate-900/90 text-white px-3 py-1.5 rounded text-[11px] font-mono tabular-nums flex items-center gap-3 pointer-events-none">
            <span>t={hoverSample.tSec.toFixed(3)}s</span>
            <span className="text-blue-300">X:{hoverSample.x.toFixed(3)}g</span>
            <span className="text-teal-300">Y:{hoverSample.y.toFixed(3)}g</span>
            <span className="text-orange-300">Z:{hoverSample.z.toFixed(3)}g</span>
          </div>
        )}
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block cursor-crosshair select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label="Three-axis acceleration waveform over two-second event window"
        >
          {/* Pre-trigger region (-0.5s to 0.0s) */}
          <rect
            x={padL}
            y={padT}
            width={Math.max(0, triggerX - padL)}
            height={plotH}
            fill="#F1F5F9"
          />
          <text
            x={padL + 6}
            y={padT + 13}
            fill="#64748B"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
          >
            PRE-TRIGGER (0.5s)
          </text>
          <text
            x={triggerX + 8}
            y={padT + 13}
            fill="#475569"
            fontSize="10"
            fontFamily="IBM Plex Mono, monospace"
          >
            POST-TRIGGER (1.5s)
          </text>

          {/* Horizontal grid lines */}
          {yTicks.map((val) => {
            const yPos = padT + ((yMax - val) / (yMax - yMin)) * plotH;
            return (
              <g key={val}>
                <line
                  x1={padL}
                  y1={yPos}
                  x2={width - padR}
                  y2={yPos}
                  stroke={val === 0 ? '#CBD5E1' : '#E2E8F0'}
                  strokeDasharray={val === 1 ? '3 3' : undefined}
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={yPos + 3}
                  textAnchor="end"
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {val}g
                </text>
              </g>
            );
          })}

          {/* Vertical time grid lines */}
          {tTicks.map((t) => {
            const xPos = padL + ((t + 0.5) / 2.0) * plotW;
            return (
              <g key={t}>
                <line
                  x1={xPos}
                  y1={padT}
                  x2={xPos}
                  y2={padT + plotH}
                  stroke={t === 0 ? '#1D4ED8' : '#E2E8F0'}
                  strokeDasharray={t === 0 ? '4 3' : undefined}
                  strokeWidth={t === 0 ? '1.25' : '1'}
                />
                <text
                  x={xPos}
                  y={height - 8}
                  textAnchor="middle"
                  fill={t === 0 ? '#1D4ED8' : '#64748B'}
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {t === 0 ? '0.0s (Trig)' : `${t > 0 ? '+' : ''}${t.toFixed(1)}s`}
                </text>
              </g>
            );
          })}

          {/* Waveforms */}
          {showX && (
            <path
              d={pathX}
              fill="none"
              stroke="#2563EB"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          )}
          {showY && (
            <path
              d={pathY}
              fill="none"
              stroke="#0D9488"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          )}
          {showZ && (
            <path
              d={pathZ}
              fill="none"
              stroke="#EA580C"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          )}

          {/* Crosshair */}
          {hoverXPos !== null && (
            <line
              x1={hoverXPos}
              y1={padT}
              x2={hoverXPos}
              y2={padT + plotH}
              stroke="#0F172A"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
