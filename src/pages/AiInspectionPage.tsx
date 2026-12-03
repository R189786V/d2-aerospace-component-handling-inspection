import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  ImagePlus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { d2Api, GeminiVisualAnalysisResponse } from '../api/d2Api';
import { SimulatorToolbar } from '../components/SimulatorToolbar';
import {
  ClassificationTag,
  DataSourceNotice,
  DecisionTag,
  SafetyWarningBanner,
} from '../components/StatusText';
import {
  D2SystemState,
  VisualReviewStatus,
} from '../types/d2';

interface AiInspectionPageProps {
  state: D2SystemState;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function AiInspectionPage({ state }: AiInspectionPageProps) {
  const [subTab, setSubTab] = useState<'CLASSIFIER' | 'CAMERA'>('CLASSIFIER');

  // Camera & Visual Inspection state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [captureSource, setCaptureSource] = useState<'WEBCAM' | 'UPLOAD'>('UPLOAD');
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [fileMeta, setFileMeta] = useState<{
    name: string;
    mimeType: string;
    sizeBytes: number;
  } | null>(null);

  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiResult, setGeminiResult] =
    useState<GeminiVisualAnalysisResponse | null>(null);
  const [manualNotes, setManualNotes] = useState('');
  const [reviewStatus, setReviewStatus] =
    useState<VisualReviewStatus>('OBSERVED_NO_VISIBLE_ANOMALY');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const activeComponent =
    state.components.find((c) => c.id === state.activeComponentId) ??
    state.components[0];
  const activeSession = state.sessions.find(
    (s) => s.id === state.activeSessionId
  );
  const latestEvent =
    state.events.find((e) => e.componentId === activeComponent?.id) ??
    state.events[0];
  const latestFeatures = latestEvent
    ? state.features.find((f) => f.eventId === latestEvent.id)
    : state.features[0];
  const latestPrediction = latestEvent
    ? state.predictions.find((p) => p.eventId === latestEvent.id)
    : state.predictions[0];
  const latestPolicy = latestEvent
    ? state.policyEvaluations.find((p) => p.eventId === latestEvent.id)
    : state.policyEvaluations[0];

  const activeModel =
    state.aiModels.find((m) => m.version === state.activeModelVersion) ??
    state.aiModels[0];

  const stopWebcam = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setWebcamActive(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
      }
    };
  }, []);

  const handleStartWebcam = async () => {
    setWebcamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError(
        'Browser webcam API unavailable in this environment. Use Upload Component Photo instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setWebcamActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch (err) {
      setWebcamError(
        err instanceof Error
          ? `Webcam permission unavailable or denied (${err.message}). Upload Component Photo remains fully operational.`
          : 'Webcam permission denied. Use Upload Component Photo below.'
      );
    }
  };

  const handleCaptureFromWebcam = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setPreviewDataUrl(dataUrl);
    setCaptureSource('WEBCAM');
    setFileMeta({
      name: `webcam-capture-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      sizeBytes: Math.round((dataUrl.length * 3) / 4),
    });
    setGeminiResult(null);
    setSaveMessage(null);
    stopWebcam();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setWebcamError(null);
    setSaveMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setWebcamError(
        `Unsupported file type (${file.type || 'unknown'}). Upload JPEG, PNG, or WEBP.`
      );
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setWebcamError('Image exceeds 5 MB limit. Choose a smaller file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreviewDataUrl(reader.result);
        setCaptureSource('UPLOAD');
        setFileMeta({
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
        });
        setGeminiResult(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunGeminiAnalysis = async () => {
    if (!previewDataUrl || !activeComponent || !activeSession) return;
    setGeminiLoading(true);
    const res = await d2Api.analyzeImageWithGemini(
      previewDataUrl,
      activeComponent.componentCode,
      activeSession.id
    );
    setGeminiResult(res);
    setGeminiLoading(false);
  };

  const handleSaveVisualInspection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewDataUrl || !fileMeta || !activeComponent || !activeSession) return;
    const saved = d2Api.saveVisualInspection({
      componentId: activeComponent.id,
      sessionId: activeSession.id,
      captureSource,
      imageDataUrl: previewDataUrl,
      fileName: fileMeta.name,
      mimeType: fileMeta.mimeType,
      fileSizeBytes: fileMeta.sizeBytes,
      geminiObservations: geminiResult?.available ? geminiResult.observations : null,
      geminiStatus: geminiResult
        ? geminiResult.available
          ? 'COMPLETED'
          : 'UNAVAILABLE'
        : 'NOT_RUN',
      geminiModel: geminiResult?.model ?? null,
      manualNotes,
      reviewStatus,
    });
    setSaveMessage(
      `Visual inspection ${saved.id} saved persistently and linked to ${activeComponent.componentCode} / ${activeSession.id}.`
    );
    setPreviewDataUrl(null);
    setFileMeta(null);
    setGeminiResult(null);
    setManualNotes('');
  };

  const sessionVisuals = state.visualInspections.filter(
    (v) => v.componentId === activeComponent?.id
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            AI Handling & Visual Inspection
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Random Forest handling classifier + deterministic D2 safety policy, paired with computer webcam / photo visual review.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('CLASSIFIER')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'CLASSIFIER'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Handling Anomaly Classifier
          </button>
          <button
            type="button"
            onClick={() => setSubTab('CAMERA')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'CAMERA'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Camera & Visual Inspection
          </button>
        </div>
      </div>

      <SimulatorToolbar
        simulator={state.simulator}
        operatingMode={state.settings.operatingMode}
      />

      {subTab === 'CLASSIFIER' ? (
        <div className="space-y-5">
          {/* AI Result Summary + Policy Trace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Random Forest Classification Result
                  </h2>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    {latestPrediction?.modelVersion ?? state.activeModelVersion} ·{' '}
                    {latestFeatures?.featureVersion ?? 'd2-feat-v1.2.0'} · UNCALIBRATED ESTIMATE (DEMO ONLY)
                  </div>
                </div>
                <DataSourceNotice
                  source={latestEvent?.dataSource ?? 'DEMO'}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Predicted Class</div>
                  <div className="mt-1">
                    <ClassificationTag
                      cls={latestPrediction?.predictedClass ?? 'UNCLASSIFIED'}
                    />
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">
                    Uncalibrated Vote Score
                  </div>
                  <div className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                    {latestPrediction ? latestPrediction.score.toFixed(3) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Policy Decision</div>
                  <div className="mt-1">
                    <DecisionTag
                      decision={
                        latestPolicy?.decision ??
                        activeSession?.currentDecision ??
                        'REVIEW_REQUIRED'
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Per-class forest vote distribution */}
              {latestPrediction && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-700">
                    Random Forest Tree Vote Distribution ({latestPrediction.totalTrees} trees · Uncalibrated)
                  </div>
                  {(
                    [
                      'NORMAL_HANDLING',
                      'IMPACT',
                      'REPEATED_ROUGH_HANDLING',
                    ] as const
                  ).map((cls) => {
                    const prob = latestPrediction.classProbabilities[cls] ?? 0;
                    const barColor =
                      cls === 'NORMAL_HANDLING'
                        ? 'bg-emerald-600'
                        : cls === 'IMPACT'
                        ? 'bg-orange-600'
                        : 'bg-rose-600';
                    return (
                      <div key={cls} className="space-y-1 text-xs">
                        <div className="flex justify-between font-mono">
                          <span className="text-slate-700">{cls}</span>
                          <span className="tabular-nums text-slate-900">
                            {(prob * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded overflow-hidden">
                          <div
                            className={`h-full ${barColor}`}
                            style={{ width: `${Math.round(prob * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs space-y-1.5">
                <div>
                  <strong className="text-slate-900">Outcome Reason:</strong>{' '}
                  <span className="text-slate-700">
                    {latestPolicy?.reason ?? 'No event analyzed yet.'}
                  </span>
                </div>
                <div>
                  <strong className="text-slate-900">Recommended Next Action:</strong>{' '}
                  <span className="text-slate-700">
                    {latestPolicy?.recommendedAction ?? '—'}
                  </span>
                </div>
              </div>

              <SafetyWarningBanner
                title="Engineering Demonstrator Boundary"
                message="Confidence scores are uncalibrated demonstration estimates. An IMPACT prediction indicates an unusual acceleration signature, not proof of physical damage or airworthiness status."
                tone="info"
              />
            </section>

            {/* Extracted Features & Deterministic Policy Layer */}
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Extracted Acceleration Features
              </h2>
              {latestFeatures ? (
                <dl className="divide-y divide-slate-100 text-xs">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Peak dynamic acceleration</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.peakDynamicAccelG.toFixed(3)} g
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Dynamic RMS</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.rmsAccelG.toFixed(3)} g
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Jerk estimate (max |da/dt|)</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.jerkEstimateGPerS.toFixed(1)} g/s
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Pulse duration (&gt;0.65g)</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.pulseDurationMs.toFixed(1)} ms
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Number of dynamic peaks</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.peakCount}
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Orientation change</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900">
                      {latestFeatures.orientationChangeDeg.toFixed(1)}°
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-600">Training envelope check</dt>
                    <dd
                      className={`font-mono font-semibold ${
                        latestFeatures.outOfRange
                          ? 'text-indigo-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {latestFeatures.outOfRange ? 'OUT OF RANGE' : 'IN RANGE'}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="text-xs text-slate-500">No feature vector available.</p>
              )}

              <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
                <div className="font-semibold text-slate-900">
                  Deterministic Policy Rule Evaluation Order
                </div>
                <ol className="space-y-1 text-[11px] text-slate-600 font-mono">
                  <li className={latestPolicy?.ruleTriggered === 'RULE_E_LATCH_HELD' ? 'font-bold text-orange-700' : ''}>
                    E. Active inspection latch persists across later readings
                  </li>
                  <li className={latestPolicy?.ruleTriggered === 'RULE_A_DATA_IDENTITY' ? 'font-bold text-orange-700' : ''}>
                    A. Invalid/incomplete/clipped/unknown MAC → INSPECTION_REQUIRED
                  </li>
                  <li className={latestPolicy?.ruleTriggered === 'RULE_B_IMPACT_ROUGH' ? 'font-bold text-orange-700' : ''}>
                    B. IMPACT or ROUGH &ge; {state.settings.impactThreshold.toFixed(2)} → Latch + OPEN_INSPECTION_TRAY
                  </li>
                  <li className={latestPolicy?.ruleTriggered === 'RULE_C_UNCERTAIN_OOR' ? 'font-bold text-indigo-700' : ''}>
                    C. Uncertain score or out-of-range features → REVIEW_REQUIRED
                  </li>
                  <li className={latestPolicy?.ruleTriggered === 'RULE_D_ELIGIBLE' ? 'font-bold text-emerald-700' : ''}>
                    D. NORMAL &ge; {state.settings.normalThreshold.toFixed(2)} + valid + healthy HW → ELIGIBLE
                  </li>
                </ol>
              </div>
            </section>
          </div>

          {/* Model Validation & Dataset Tracker */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-700" />
                  D2 Classifier Validation & Dataset Collection Tracker
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Session-grouped validation splits prevent sample leakage. Proposed engineering targets are kept distinct from synthetic demonstration results.
                </p>
              </div>
              <button
                type="button"
                onClick={() => d2Api.trainDemoModel()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Run Session-Grouped Demo Validation (90 Sessions)
              </button>
            </div>

            {activeModel && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">
                    Active Model Metadata
                  </div>
                  <dl className="space-y-1.5">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Version</dt>
                      <dd className="font-mono text-slate-900">{activeModel.version}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Status</dt>
                      <dd className="font-mono font-semibold text-amber-700">
                        {activeModel.status}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Calibration</dt>
                      <dd className="font-mono text-slate-800">
                        {activeModel.calibrationStatus}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Dataset Split</dt>
                      <dd className="font-mono text-slate-800">
                        {activeModel.splitStrategy}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Sequences (N / I / R)</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {activeModel.collectedSequences.NORMAL_HANDLING} /{' '}
                        {activeModel.collectedSequences.IMPACT} /{' '}
                        {activeModel.collectedSequences.REPEATED_ROUGH_HANDLING} (Target 30/30/30)
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">
                    Synthetic Demo Results vs Proposed Targets
                  </div>
                  <dl className="space-y-1.5">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Demo Detection Rate</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {(activeModel.achievedDetectionRate * 100).toFixed(1)}%{' '}
                        <span className="text-slate-400">
                          (Target &ge; 95%)
                        </span>
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Demo False Inspection</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {(activeModel.achievedFalseInspectionRate * 100).toFixed(1)}%{' '}
                        <span className="text-slate-400">
                          (Target &le; 5%)
                        </span>
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Out-of-Range Rate</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {(activeModel.achievedOutOfRangeRate * 100).toFixed(1)}%
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Decision Latency</dt>
                      <dd className="font-mono tabular-nums text-slate-900">
                        {activeModel.meanDecisionLatencyMs} ms{' '}
                        <span className="text-slate-400">(Target &le; 3.0s)</span>
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-2">
                  <div className="font-semibold text-slate-900">
                    Confusion Matrix (Demo Validation)
                  </div>
                  <table className="w-full text-[11px] font-mono border border-slate-200 text-center">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="p-1.5 border border-slate-200">Actual \ Pred</th>
                        <th className="p-1.5 border border-slate-200">NORM</th>
                        <th className="p-1.5 border border-slate-200">IMP</th>
                        <th className="p-1.5 border border-slate-200">ROUGH</th>
                      </tr>
                    </thead>
                    <tbody>
                      {['NORM', 'IMP', 'ROUGH'].map((rowLabel, rIdx) => (
                        <tr key={rowLabel}>
                          <td className="p-1.5 border border-slate-200 bg-slate-50 font-semibold">
                            {rowLabel}
                          </td>
                          {activeModel.confusionMatrix[rIdx].map((val, cIdx) => (
                            <td
                              key={cIdx}
                              className={`p-1.5 border border-slate-200 tabular-nums ${
                                rIdx === cIdx
                                  ? 'bg-emerald-50 font-bold text-emerald-900'
                                  : val > 0
                                  ? 'bg-orange-50 text-orange-900'
                                  : 'text-slate-500'
                              }`}
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Camera & Visual Inspection Tab */
        <div className="space-y-5">
          <SafetyWarningBanner
            title="Visual Inspection Policy Safeguard"
            message="Uses the operator computer's webcam or uploaded component photo (no dedicated station camera hardware required). Optional visual AI notes are descriptive only — they never certify airworthiness and never override the D2 handling classifier or deterministic safety policy."
            tone="info"
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Capture / Upload & Preview */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Image Acquisition
                  </h2>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    Linked: {activeComponent?.componentCode ?? '—'} ·{' '}
                    {activeSession?.id ?? '—'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartWebcam}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Use Computer Webcam
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {webcamError && (
                <div className="bg-orange-50 border border-orange-200 rounded p-3 text-xs text-orange-900">
                  {webcamError}
                </div>
              )}

              {webcamActive && (
                <div className="space-y-3">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full rounded-md bg-slate-900 aspect-video object-cover"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCaptureFromWebcam}
                      className="px-4 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800"
                    >
                      Capture Image
                    </button>
                    <button
                      type="button"
                      onClick={stopWebcam}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 text-slate-700"
                    >
                      Stop Webcam
                    </button>
                  </div>
                </div>
              )}

              {!webcamActive && previewDataUrl && (
                <div className="space-y-3">
                  <img
                    src={previewDataUrl}
                    alt="Component visual inspection preview"
                    className="w-full max-h-72 object-contain rounded-md border border-slate-200 bg-slate-50"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-600">
                      {fileMeta?.name} · {captureSource} ·{' '}
                      {fileMeta ? `${Math.round(fileMeta.sizeBytes / 1024)} KB` : ''}
                    </span>
                    <div className="flex items-center gap-2">
                      {captureSource === 'WEBCAM' && (
                        <button
                          type="button"
                          onClick={handleStartWebcam}
                          className="text-blue-700 hover:text-blue-900 font-medium"
                        >
                          Retake
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewDataUrl(null);
                          setFileMeta(null);
                          setGeminiResult(null);
                        }}
                        className="inline-flex items-center gap-1 text-red-700 hover:text-red-900 font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!webcamActive && !previewDataUrl && (
                <div className="border-2 border-dashed border-slate-200 rounded-lg p-8 text-center space-y-2">
                  <ImagePlus className="w-8 h-8 text-slate-400 mx-auto" />
                  <div className="text-xs font-medium text-slate-700">
                    Start computer webcam or upload a JPEG/PNG/WEBP photo (max 5 MB)
                  </div>
                  <p className="text-[11px] text-slate-500">
                    If webcam permission is denied or unavailable, photo upload works independently.
                  </p>
                </div>
              )}
            </section>

            {/* Visual Observations & Submission Form */}
            <section className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  Visual Observations & Review Submission
                </h2>
                {state.settings.geminiVisualEnabled && previewDataUrl && (
                  <button
                    type="button"
                    disabled={geminiLoading}
                    onClick={handleRunGeminiAnalysis}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {geminiLoading ? 'Analyzing...' : 'Optional Gemini Visual Notes'}
                  </button>
                )}
              </div>

              {geminiResult && (
                <div
                  className={`border rounded-md p-3 text-xs space-y-1.5 ${
                    geminiResult.available
                      ? 'bg-teal-50 border-teal-200 text-teal-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="font-semibold flex items-center justify-between">
                    <span>
                      {geminiResult.available
                        ? `Visual AI Descriptive Notes (${geminiResult.model})`
                        : 'Visual AI Unavailable — Manual Review Active'}
                    </span>
                  </div>
                  {geminiResult.available ? (
                    <p className="whitespace-pre-line leading-relaxed">
                      {geminiResult.observations}
                    </p>
                  ) : (
                    <p>{geminiResult.error ?? geminiResult.disclaimer}</p>
                  )}
                  <div className="text-[11px] opacity-80 border-t border-black/10 pt-1">
                    {geminiResult.disclaimer}
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveVisualInspection} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Visual Review Status
                  </label>
                  <select
                    value={reviewStatus}
                    onChange={(e) =>
                      setReviewStatus(e.target.value as VisualReviewStatus)
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                  >
                    <option value="OBSERVED_NO_VISIBLE_ANOMALY">
                      OBSERVED_NO_VISIBLE_ANOMALY
                    </option>
                    <option value="ANOMALY_NOTED">ANOMALY_NOTED</option>
                    <option value="REQUIRES_FOLLOWUP">REQUIRES_FOLLOWUP</option>
                    <option value="PENDING">PENDING</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Manual Operator Inspection Notes
                  </label>
                  <textarea
                    rows={4}
                    value={manualNotes}
                    onChange={(e) => setManualNotes(e.target.value)}
                    placeholder="Record visual observations of foam seating, case corners, fasteners, or surface marks..."
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>

                {saveMessage && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-2 rounded flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{saveMessage}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!previewDataUrl}
                  className="w-full py-2 px-4 rounded-md bg-blue-700 text-white font-medium hover:bg-blue-800 disabled:opacity-40 transition-colors"
                >
                  Save Visual Inspection to Session & Record
                </button>
              </form>
            </section>
          </div>

          {/* Saved Visual Inspections for Active Component */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Stored Visual Inspections for {activeComponent?.componentCode ?? 'Component'} ({sessionVisuals.length})
            </h2>
            {sessionVisuals.length === 0 ? (
              <p className="text-xs text-slate-500">
                No visual inspection images stored yet for this component.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {sessionVisuals.map((v) => (
                  <div
                    key={v.id}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 flex flex-col"
                  >
                    <img
                      src={v.imageDataUrl}
                      alt={v.fileName}
                      className="w-full h-40 object-cover bg-slate-200"
                    />
                    <div className="p-3 space-y-1.5 text-xs flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {v.id}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {v.captureSource}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-blue-800">
                        {v.reviewStatus}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {v.operatorName} · {new Date(v.capturedAt).toLocaleString()}
                      </div>
                      {v.manualNotes && (
                        <p className="text-slate-700">{v.manualNotes}</p>
                      )}
                      {v.geminiObservations && (
                        <div className="bg-white border border-slate-200 rounded p-2 text-[11px] text-slate-600">
                          <span className="font-semibold text-teal-800">
                            Visual AI Notes:
                          </span>{' '}
                          {v.geminiObservations}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
