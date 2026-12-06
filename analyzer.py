"""Local read-only WinGo history analyzer using only stdlib HTTP + scikit-learn."""
from __future__ import annotations

from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
import json

import numpy as np
from sklearn.ensemble import ExtraTreesClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, log_loss
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

HOST = "127.0.0.1"
PORT = 8765
MIN_ROUNDS = 120
WINDOWS = (10, 25, 50)


def _feature_vector(nums: list[int], index: int) -> list[float]:
    """Features use only prior results; the target round is never included."""
    features: list[float] = []
    for window in WINDOWS:
        hist = nums[max(0, index - window):index]
        denom = max(1, len(hist))
        counts = Counter(hist)
        features.extend(counts.get(n, 0) / denom for n in range(10))
        features.append(sum(n >= 5 for n in hist) / denom)
        features.append(sum(n <= 4 for n in hist) / denom)
    for lag in range(1, 11):
        features.append(nums[index - lag] / 9 if index >= lag else -1.0)
    streak = 0
    if index:
        last = nums[index - 1]
        for j in range(index - 1, max(-1, index - 21), -1):
            if nums[j] == last:
                streak += 1
            else:
                break
    features.append(min(streak, 20) / 20)
    features.append(float(nums[index - 1] >= 5) if index else 0.5)
    return features


def _align_probabilities(model: Any, matrix: np.ndarray, all_classes: np.ndarray) -> np.ndarray:
    raw = model.predict_proba(matrix)
    classes = model.classes_ if hasattr(model, "classes_") else model[-1].classes_
    aligned = np.zeros((len(matrix), len(all_classes)), dtype=float)
    for col, cls in enumerate(classes):
        idx = int(np.where(all_classes == int(cls))[0][0])
        aligned[:, idx] = raw[:, col]
    return aligned


def _clean_rows(raw_rows: Any) -> list[dict[str, Any]]:
    if not isinstance(raw_rows, list):
        return []
    by_period: dict[str, dict[str, Any]] = {}
    for row in raw_rows:
        if not isinstance(row, dict):
            continue
        period = str(row.get("period", "")).strip()
        try:
            number = int(row.get("number"))
        except (TypeError, ValueError):
            continue
        if not period.isdigit() or not 0 <= number <= 9:
            continue
        by_period[period] = {
            "period": period,
            "number": number,
            "bigSmall": "Big" if number >= 5 else "Small",
            "colour": "Red+Violet" if number == 0 else "Green+Violet" if number == 5 else "Green" if number in (1, 3, 7, 9) else "Red",
        }
    return sorted(by_period.values(), key=lambda r: r["period"])


def analyze_rows(raw_rows: Any) -> dict[str, Any]:
    rows = _clean_rows(raw_rows)
    nums = [r["number"] for r in rows]
    n = len(nums)
    summary = {
        "rounds": n,
        "number_frequency": {str(i): int(nums.count(i)) for i in range(10)},
        "big_count": int(sum(x >= 5 for x in nums)),
        "small_count": int(sum(x <= 4 for x in nums)),
        "unique_periods": len({r["period"] for r in rows}),
    }
    if n < MIN_ROUNDS:
        return {
            "status": "insufficient_data",
            **summary,
            "minimum_rounds": MIN_ROUNDS,
            "message": f"Collected {n} clean unique rounds. At least {MIN_ROUNDS} are required for this experimental ML evaluation.",
            "warning": "More data does not make a random draw predictable. No profit or accuracy is guaranteed.",
        }

    X = np.asarray([_feature_vector(nums, i) for i in range(50, n)], dtype=float)
    y = np.asarray(nums[50:], dtype=int)
    if len(y) < 50:
        return {"status": "insufficient_data", **summary, "message": "Not enough supervised training samples."}

    split = min(max(int(len(y) * 0.8), 1), len(y) - 1)
    X_train, X_test = X[:split], X[split:]
    y_train, y_test = y[:split], y[split:]
    classes = np.arange(10)

    models = [
        ("Random Forest", RandomForestClassifier(n_estimators=160, min_samples_leaf=3, max_features="sqrt", class_weight="balanced_subsample", random_state=42, n_jobs=-1)),
        ("Extra Trees", ExtraTreesClassifier(n_estimators=160, min_samples_leaf=3, max_features="sqrt", class_weight="balanced", random_state=42, n_jobs=-1)),
        ("Logistic Regression", make_pipeline(StandardScaler(), LogisticRegression(max_iter=1200, class_weight="balanced", C=0.5))),
    ]

    evaluated: dict[str, dict[str, Any]] = {}
    test_probability_matrices = []
    future_probability_matrices = []
    X_future = np.asarray([_feature_vector(nums, len(nums))], dtype=float)

    for name, model in models:
        try:
            if len(np.unique(y_train)) < 2:
                continue
            # First fit on the earlier time segment and evaluate only on later unseen rounds.
            model.fit(X_train, y_train)
            test_probs = _align_probabilities(model, X_test, classes)
            predictions = classes[np.argmax(test_probs, axis=1)]
            accuracy = float(accuracy_score(y_test, predictions))
            majority_baseline = Counter(y_train).most_common(1)[0][1] / len(y_train)
            try:
                loss = float(log_loss(y_test, test_probs, labels=classes))
            except Exception:
                loss = None

            # After honest holdout scoring, refit on all known rounds for the next-result estimate.
            model.fit(X, y)
            future_probs = _align_probabilities(model, X_future, classes)

            evaluated[name] = {
                "accuracy_percent": round(accuracy * 100, 2),
                "training_majority_baseline_percent": round(majority_baseline * 100, 2),
                "log_loss": round(loss, 4) if loss is not None else None,
                "test_samples": int(len(y_test)),
                "forecast_fit_samples": int(len(y)),
            }
            test_probability_matrices.append(test_probs)
            future_probability_matrices.append(future_probs)
        except Exception as exc:
            evaluated[name] = {"error": str(exc)[:240]}

    if not future_probability_matrices:
        return {"status": "training_failed", **summary, "model_evaluation": evaluated}

    ensemble_test = np.mean(test_probability_matrices, axis=0)
    ensemble_future = np.mean(future_probability_matrices, axis=0)[0]
    ensemble_accuracy = float(accuracy_score(y_test, classes[np.argmax(ensemble_test, axis=1)]))
    baseline_accuracy = Counter(y_train).most_common(1)[0][1] / len(y_train)
    has_edge = ensemble_accuracy > baseline_accuracy

    order = np.argsort(ensemble_future)[::-1]
    big_prob = float(ensemble_future[5:].sum())
    small_prob = float(ensemble_future[:5].sum())
    assessment = (
        "The ensemble beat the training-majority baseline on this chronological holdout, but this is not proof of future predictability."
        if has_edge else
        "No predictive advantage over the simple majority baseline was demonstrated on this chronological holdout. Treat output as descriptive only."
    )

    candidates = [
        {"number": int(i), "probability_percent": round(float(ensemble_future[i] * 100), 2)}
        for i in order[:3]
    ]
    return {
        "status": "ok",
        **summary,
        "supervised_samples": int(len(y)),
        "next_result_estimate": {
            "number": int(order[0]),
            "probability_percent": round(float(ensemble_future[order[0]] * 100), 2),
            "label": "highest-ranked model candidate; not a guaranteed prediction",
        },
        "number_candidates": candidates,
        "big_small": {
            "Big_percent": round(big_prob * 100, 2),
            "Small_percent": round(small_prob * 100, 2),
        },
        "model_evaluation": evaluated,
        "ensemble_holdout_accuracy_percent": round(ensemble_accuracy * 100, 2),
        "training_majority_baseline_percent": round(baseline_accuracy * 100, 2),
        "predictive_edge_demonstrated": bool(has_edge),
        "assessment": assessment,
        "warning": "Model probabilities are experimental and not guaranteed to be calibrated. If rounds are independently random, past outcomes cannot reliably predict the next result. 100% profit and 0% loss cannot be promised.",
    }


class AnalyzerHandler(BaseHTTPRequestHandler):
    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(204, {})

    def do_GET(self):
        if self.path in ("/", "/health"):
            self._send_json(200, {
                "service": "WinGo Local History Analyzer",
                "status": "ok",
                "endpoint": "POST /analyze",
                "note": "Read-only analysis; no betting or credential handling.",
            })
        else:
            self._send_json(404, {"error": "Not found"})

    def do_POST(self):
        if self.path != "/analyze":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size <= 0 or size > 10_000_000:
                self._send_json(400, {"error": "Invalid request size"})
                return
            payload = json.loads(self.rfile.read(size).decode("utf-8"))
            result = analyze_rows(payload.get("rows", []))
            self._send_json(200, result)
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)[:300]})

    def log_message(self, fmt: str, *args: Any) -> None:
        print("[local-analyzer] " + fmt % args)


if __name__ == "__main__":
    print(f"WinGo local analyzer running at http://{HOST}:{PORT}/")
    print("Health check: http://127.0.0.1:8765/health")
    print("Press Ctrl+C to stop.")
    ThreadingHTTPServer((HOST, PORT), AnalyzerHandler).serve_forever()
