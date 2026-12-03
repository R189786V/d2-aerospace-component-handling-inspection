from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple
import math
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import confusion_matrix
from sklearn.model_selection import GroupShuffleSplit

FEATURE_VERSION = "d2-feat-v1.2.0"
CLASSES = ["NORMAL_HANDLING", "IMPACT", "REPEATED_ROUGH_HANDLING"]


@dataclass
class ExtractedFeatureVector:
    peak_dynamic_accel_g: float
    rms_accel_g: float
    jerk_estimate_g_per_s: float
    pulse_duration_ms: float
    peak_count: int
    orientation_change_deg: float
    out_of_range: bool
    out_of_range_reasons: List[str]

    def to_array(self) -> np.ndarray:
        return np.array(
            [
                self.peak_dynamic_accel_g,
                self.rms_accel_g,
                self.jerk_estimate_g_per_s,
                self.pulse_duration_ms,
                float(self.peak_count),
                self.orientation_change_deg,
            ],
            dtype=float,
        )


def extract_features(samples: List[Dict[str, float]]) -> ExtractedFeatureVector:
    if not samples:
        return ExtractedFeatureVector(
            0.0, 0.0, 0.0, 0.0, 0, 0.0, True, ["No samples provided"]
        )

    t = np.array([s["t_sec"] for s in samples], dtype=float)
    x = np.array([s["x"] for s in samples], dtype=float)
    y = np.array([s["y"] for s in samples], dtype=float)
    z = np.array([s["z"] for s in samples], dtype=float)

    mag = np.sqrt(x**2 + y**2 + z**2)
    dyn = np.abs(mag - 1.0)
    peak_dyn = float(np.max(dyn))
    rms = float(np.sqrt(np.mean(dyn**2)))

    if len(samples) > 1:
        dt = np.maximum(np.diff(t), 1e-3)
        jx = np.diff(x) / dt
        jy = np.diff(y) / dt
        jz = np.diff(z) / dt
        jerk = float(np.max(np.sqrt(jx**2 + jy**2 + jz**2)))
        sample_period_ms = float(np.mean(dt) * 1000.0)
    else:
        jerk = 0.0
        sample_period_ms = 2.5

    pulse_duration_ms = float(np.sum(dyn >= 0.65) * sample_period_ms)

    peak_count = 0
    last_idx = -100
    for i in range(1, len(dyn) - 1):
        if (
            dyn[i] >= 1.15
            and dyn[i] >= dyn[i - 1]
            and dyn[i] >= dyn[i + 1]
            and (i - last_idx) >= 24
        ):
            peak_count += 1
            last_idx = i

    head_n = max(1, min(80, len(samples) // 4))
    v1 = np.array([np.mean(x[:head_n]), np.mean(y[:head_n]), np.mean(z[:head_n])])
    v2 = np.array([np.mean(x[-head_n:]), np.mean(y[-head_n:]), np.mean(z[-head_n:])])
    n1 = float(np.linalg.norm(v1)) or 1.0
    n2 = float(np.linalg.norm(v2)) or 1.0
    cos_t = max(-1.0, min(1.0, float(np.dot(v1, v2) / (n1 * n2))))
    orient_deg = float(math.degrees(math.acos(cos_t)))

    oor_reasons: List[str] = []
    if peak_dyn > 7.75:
        oor_reasons.append("Peak dynamic acceleration exceeds training envelope.")
    if jerk > 2200.0:
        oor_reasons.append("Jerk exceeds training envelope.")
    if len(samples) < 400:
        oor_reasons.append("Insufficient sample density.")

    return ExtractedFeatureVector(
        peak_dynamic_accel_g=round(peak_dyn, 3),
        rms_accel_g=round(rms, 3),
        jerk_estimate_g_per_s=round(jerk, 1),
        pulse_duration_ms=round(pulse_duration_ms, 1),
        peak_count=peak_count,
        orientation_change_deg=round(orient_deg, 1),
        out_of_range=len(oor_reasons) > 0,
        out_of_range_reasons=oor_reasons,
    )


class D2HandlingClassifierService:
    def __init__(self) -> None:
        self.model: Optional[RandomForestClassifier] = None
        self.model_version = "d2-rf-untrained"
        self.status = "UNTRAINED"

    def train_session_grouped(
        self,
        features_x: np.ndarray,
        labels_y: np.ndarray,
        session_groups: np.ndarray,
        version: str = "d2-rf-v1.0-demo",
    ) -> Dict[str, object]:
        splitter = GroupShuffleSplit(n_splits=1, test_size=0.25, random_state=42)
        train_idx, test_idx = next(splitter.split(features_x, labels_y, groups=session_groups))

        clf = RandomForestClassifier(
            n_estimators=100,
            max_depth=6,
            random_state=42,
            class_weight="balanced",
        )
        clf.fit(features_x[train_idx], labels_y[train_idx])
        preds = clf.predict(features_x[test_idx])
        cm = confusion_matrix(labels_y[test_idx], preds, labels=CLASSES)

        self.model = clf
        self.model_version = version
        self.status = "DEMONSTRATION_ONLY"

        return {
            "version": version,
            "feature_version": FEATURE_VERSION,
            "status": self.status,
            "calibration_status": "UNCALIBRATED_ESTIMATE",
            "confusion_matrix": cm.tolist(),
        }

    def predict(self, feat: ExtractedFeatureVector) -> Tuple[str, float, Dict[str, float]]:
        if self.model is None:
            return "INVALID_INPUT", 0.0, {c: 0.0 for c in CLASSES}
        probs = self.model.predict_proba(feat.to_array().reshape(1, -1))[0]
        class_probs = {str(c): round(float(p), 3) for c, p in zip(self.model.classes_, probs)}
        best_cls = max(class_probs, key=lambda k: class_probs[k])
        return best_cls, class_probs[best_cls], class_probs


def evaluate_policy(
    *,
    is_valid_window: bool,
    validation_issues: List[str],
    predicted_class: str,
    score: float,
    out_of_range: bool,
    session_latch_active: bool,
    hardware_healthy: bool,
    impact_threshold: float = 0.80,
    normal_threshold: float = 0.90,
) -> Dict[str, object]:
    if session_latch_active:
        return {
            "decision": "INSPECTION_REQUIRED",
            "rule_triggered": "RULE_E_LATCH_HELD",
            "latch_active": True,
            "auto_tray_request": False,
            "reason": "Existing INSPECTION_REQUIRED latch persists across later readings.",
        }

    if not is_valid_window:
        return {
            "decision": "INSPECTION_REQUIRED",
            "rule_triggered": "RULE_A_DATA_IDENTITY",
            "latch_active": True,
            "auto_tray_request": False,
            "reason": f"Rule A Hold: {' '.join(validation_issues)}",
        }

    if predicted_class in ("IMPACT", "REPEATED_ROUGH_HANDLING") and score >= impact_threshold:
        return {
            "decision": "INSPECTION_REQUIRED",
            "rule_triggered": "RULE_B_IMPACT_ROUGH",
            "latch_active": True,
            "auto_tray_request": True,
            "reason": f"Rule B Trigger: {predicted_class} uncalibrated score {score:.2f} >= {impact_threshold:.2f}.",
        }

    if out_of_range or predicted_class != "NORMAL_HANDLING" or score < normal_threshold:
        return {
            "decision": "REVIEW_REQUIRED",
            "rule_triggered": "RULE_C_UNCERTAIN_OOR",
            "latch_active": False,
            "auto_tray_request": False,
            "reason": f"Rule C Review: class={predicted_class}, score={score:.2f}, out_of_range={out_of_range}.",
        }

    if not hardware_healthy:
        return {
            "decision": "REVIEW_REQUIRED",
            "rule_triggered": "RULE_C_UNCERTAIN_OOR",
            "latch_active": False,
            "auto_tray_request": False,
            "reason": "NORMAL_HANDLING met threshold, but station hardware/comms are unhealthy.",
        }

    return {
        "decision": "ELIGIBLE",
        "rule_triggered": "RULE_D_ELIGIBLE",
        "latch_active": False,
        "auto_tray_request": False,
        "reason": f"Rule D Eligible: NORMAL_HANDLING score {score:.2f} >= {normal_threshold:.2f} with complete valid history.",
    }
