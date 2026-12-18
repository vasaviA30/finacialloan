"""
Evaluation report printer for TrustLend's trained credit-risk model.
Reads TrustLend/ai-engine/evaluation/metrics.json produced by train_model.py.
"""

import json
from pathlib import Path

METRICS_PATH = Path(__file__).resolve().parent / "metrics.json"


def main() -> None:
    if not METRICS_PATH.exists():
        raise SystemExit("metrics.json not found. Run python3 training/train_model.py first.")
    data = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    print("TrustLend Credit Risk Model — Held-Out Evaluation Metrics")
    print("=" * 58)
    print(f"Test Samples : {data['test_samples']}")
    print(f"Accuracy     : {data['accuracy']:.4f}")
    print(f"Precision    : {data['precision']:.4f}")
    print(f"Recall       : {data['recall']:.4f}")
    print(f"F1 Score     : {data['f1_score']:.4f}")
    print(f"ROC-AUC      : {data['roc_auc']:.4f}")
    cm = data["confusion_matrix"]
    print(f"Confusion    : TN={cm['true_negative']}  FP={cm['false_positive']}  FN={cm['false_negative']}  TP={cm['true_positive']}")


if __name__ == "__main__":
    main()
