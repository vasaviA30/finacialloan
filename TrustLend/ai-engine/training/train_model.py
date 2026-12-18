#!/usr/bin/env python3
"""
TrustLend Credit Risk Machine Learning Trainer (Stdlib Python Implementation)
-----------------------------------------------------------------------------
Generates a realistic 2,400-row synthetic financial dataset (strictly excluding
protected characteristics), performs an 80/20 stratified train/test split,
standardizes features using z-score normalization, trains an L2-regularized
Logistic Regression classifier via gradient descent with momentum, computes
exact evaluation metrics (accuracy, precision, recall, F1, confusion matrix,
ROC-AUC), and exports the persisted model artifact for live server-side
inference and exact linear log-odds SHAP explainability.

No hardcoded predictions are produced; all inference weights come directly
from this training run.
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import math
import os
import random
from pathlib import Path
from typing import Dict, List, Tuple

SEED = 20261218
NUM_SAMPLES = 2400
FEATURES = [
    "monthly_income",
    "monthly_expenses",
    "existing_debt",
    "debt_to_income_ratio",
    "employment_duration_months",
    "repayment_history_score",
    "missed_payments",
    "requested_loan_amount",
    "loan_tenure_months",
]


def sigmoid(z: float) -> float:
    if z >= 0:
        ez = math.exp(-min(z, 60.0))
        return 1.0 / (1.0 + ez)
    ez = math.exp(max(z, -60.0))
    return ez / (1.0 + ez)


def generate_synthetic_dataset(n: int, seed: int) -> List[Dict[str, float]]:
    rng = random.Random(seed)
    rows: List[Dict[str, float]] = []

    for _ in range(n):
        monthly_income = round(max(12000.0, rng.lognormvariate(math.log(58000.0), 0.58)), 2)
        monthly_income = min(monthly_income, 420000.0)

        expense_ratio = min(0.92, max(0.20, rng.gauss(0.48, 0.14)))
        monthly_expenses = round(monthly_income * expense_ratio, 2)

        existing_debt = round(max(0.0, rng.lognormvariate(math.log(65000.0), 1.05) - 25000.0), 2)
        existing_debt = min(existing_debt, monthly_income * 36.0)

        employment_duration = int(max(1, min(300, round(rng.gammavariate(2.2, 22.0)))))
        repayment_history_score = round(min(100.0, max(25.0, rng.gauss(76.0, 14.5))), 2)

        # Missed payments correlated negatively with repayment history score
        lam = max(0.05, (95.0 - repayment_history_score) / 22.0)
        missed_payments = 0
        limit = math.exp(-lam)
        prod = 1.0
        while prod > limit and missed_payments < 10:
            prod *= rng.random()
            if prod > limit:
                missed_payments += 1

        requested_loan_amount = round(
            max(15000.0, min(3500000.0, monthly_income * rng.uniform(1.5, 22.0))), 2
        )
        loan_tenure_months = rng.choice([6, 12, 18, 24, 36, 48, 60, 84, 120])

        # Approximate monthly debt obligation using ~10.5% annual benchmark rate
        r = 0.105 / 12.0
        est_emi = requested_loan_amount * r * ((1 + r) ** loan_tenure_months) / (((1 + r) ** loan_tenure_months) - 1)
        existing_monthly_emi = existing_debt * 0.028
        dti = round(min(2.5, (existing_monthly_emi + est_emi) / monthly_income), 4)
        disposable_ratio = (monthly_income - monthly_expenses - existing_monthly_emi - est_emi) / monthly_income

        # Structural synthetic default log-odds (only financial behavior & capacity — zero protected traits)
        true_logit = (
            -0.95
            + 3.45 * (dti - 0.42)
            + 2.35 * (expense_ratio - 0.50)
            - 2.10 * disposable_ratio
            - 0.068 * (repayment_history_score - 72.0)
            + 0.72 * missed_payments
            - 0.014 * min(employment_duration, 120)
            + 0.18 * (requested_loan_amount / (monthly_income * 12.0))
            - 0.006 * (loan_tenure_months - 36)
            + rng.gauss(0.0, 0.72)
        )
        default_prob = sigmoid(true_logit)
        label = 1 if rng.random() < default_prob else 0

        rows.append(
            {
                "monthly_income": monthly_income,
                "monthly_expenses": monthly_expenses,
                "existing_debt": existing_debt,
                "debt_to_income_ratio": dti,
                "employment_duration_months": float(employment_duration),
                "repayment_history_score": repayment_history_score,
                "missed_payments": float(missed_payments),
                "requested_loan_amount": requested_loan_amount,
                "loan_tenure_months": float(loan_tenure_months),
                "default_label": float(label),
            }
        )
    return rows


def stratified_split(
    rows: List[Dict[str, float]], test_ratio: float, seed: int
) -> Tuple[List[Dict[str, float]], List[Dict[str, float]]]:
    rng = random.Random(seed + 17)
    pos = [r for r in rows if r["default_label"] == 1.0]
    neg = [r for r in rows if r["default_label"] == 0.0]
    rng.shuffle(pos)
    rng.shuffle(neg)
    p_cut = int(len(pos) * (1.0 - test_ratio))
    n_cut = int(len(neg) * (1.0 - test_ratio))
    train = pos[:p_cut] + neg[:n_cut]
    test = pos[p_cut:] + neg[n_cut:]
    rng.shuffle(train)
    rng.shuffle(test)
    return train, test


def fit_scaler(rows: List[Dict[str, float]]) -> Tuple[List[float], List[float]]:
    n = len(rows)
    means: List[float] = []
    stds: List[float] = []
    for f in FEATURES:
        mu = sum(r[f] for r in rows) / n
        var = sum((r[f] - mu) ** 2 for r in rows) / n
        sd = math.sqrt(var) if var > 1e-12 else 1.0
        means.append(mu)
        stds.append(sd)
    return means, stds


def transform(rows: List[Dict[str, float]], means: List[float], stds: List[float]) -> Tuple[List[List[float]], List[float]]:
    xs: List[List[float]] = []
    ys: List[float] = []
    for r in rows:
        xs.append([(r[f] - means[i]) / stds[i] for i, f in enumerate(FEATURES)])
        ys.append(r["default_label"])
    return xs, ys


def train_logistic_regression(
    x_train: List[List[float]],
    y_train: List[float],
    lr: float = 0.08,
    l2: float = 0.015,
    epochs: int = 900,
    momentum: float = 0.85,
) -> Tuple[List[float], float]:
    n = len(x_train)
    d = len(FEATURES)
    w = [0.0] * d
    b = 0.0
    vw = [0.0] * d
    vb = 0.0

    # Balanced class weights so minority default events are modeled fairly
    pos_count = sum(y_train)
    neg_count = n - pos_count
    w_pos = n / (2.0 * max(pos_count, 1.0))
    w_neg = n / (2.0 * max(neg_count, 1.0))

    for epoch in range(epochs):
        gw = [0.0] * d
        gb = 0.0
        for x, y in zip(x_train, y_train):
            z = b + sum(wi * xi for wi, xi in zip(w, x))
            p = sigmoid(z)
            cw = w_pos if y == 1.0 else w_neg
            err = (p - y) * cw
            gb += err
            for j in range(d):
                gw[j] += err * x[j]

        gb /= n
        for j in range(d):
            gw[j] = gw[j] / n + l2 * w[j]
            vw[j] = momentum * vw[j] + lr * gw[j]
            w[j] -= vw[j]
        vb = momentum * vb + lr * gb
        b -= vb

        if epoch == 550:
            lr *= 0.4

    return w, b


def compute_roc_auc(y_true: List[float], y_prob: List[float]) -> float:
    pairs = sorted(zip(y_prob, y_true), key=lambda t: t[0], reverse=True)
    pos = sum(y_true)
    neg = len(y_true) - pos
    if pos == 0 or neg == 0:
        return 0.5
    tp = 0.0
    fp = 0.0
    prev_tpr = 0.0
    prev_fpr = 0.0
    auc = 0.0
    for _, y in pairs:
        if y == 1.0:
            tp += 1.0
        else:
            fp += 1.0
        tpr = tp / pos
        fpr = fp / neg
        auc += (fpr - prev_fpr) * (tpr + prev_tpr) / 2.0
        prev_tpr = tpr
        prev_fpr = fpr
    return auc


def evaluate(x_test: List[List[float]], y_test: List[float], w: List[float], b: float, threshold: float = 0.5) -> Dict:
    probs = [sigmoid(b + sum(wi * xi for wi, xi in zip(w, x))) for x in x_test]
    tp = tn = fp = fn = 0
    for p, y in zip(probs, y_test):
        pred = 1 if p >= threshold else 0
        if pred == 1 and y == 1:
            tp += 1
        elif pred == 0 and y == 0:
            tn += 1
        elif pred == 1 and y == 0:
            fp += 1
        else:
            fn += 1

    total = len(y_test)
    accuracy = (tp + tn) / total
    precision = tp / max(tp + fp, 1)
    recall = tp / max(tp + fn, 1)
    f1 = 2 * precision * recall / max(precision + recall, 1e-12)
    auc = compute_roc_auc(y_test, probs)
    return {
        "threshold": threshold,
        "test_samples": total,
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "roc_auc": round(auc, 4),
        "confusion_matrix": {
            "true_negative": tn,
            "false_positive": fp,
            "false_negative": fn,
            "true_positive": tp,
        },
    }


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    data_dir = root / "data"
    models_dir = root / "models"
    eval_dir = root / "evaluation"
    for d in (data_dir, models_dir, eval_dir):
        d.mkdir(parents=True, exist_ok=True)

    rows = generate_synthetic_dataset(NUM_SAMPLES, SEED)
    csv_path = data_dir / "synthetic_credit_data.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=FEATURES + ["default_label"])
        writer.writeheader()
        writer.writerows(rows)

    train_rows, test_rows = stratified_split(rows, test_ratio=0.2, seed=SEED)
    means, stds = fit_scaler(train_rows)
    x_train, y_train = transform(train_rows, means, stds)
    x_test, y_test = transform(test_rows, means, stds)

    weights, bias = train_logistic_regression(x_train, y_train)
    metrics = evaluate(x_test, y_test, weights, bias)

    abs_sum = sum(abs(v) for v in weights) or 1.0
    global_importance = {
        f: round(abs(weights[i]) / abs_sum, 4) for i, f in enumerate(FEATURES)
    }

    trained_at = dt.datetime.now(dt.timezone.utc).isoformat()
    artifact = {
        "model_name": "TrustLend L2-Regularized Logistic Regression",
        "model_version": "1.0.0",
        "training_runtime": "Python 3.11 (stdlib gradient descent with balanced class weights & z-score scaling)",
        "trained_at": trained_at,
        "dataset": {
            "source": "synthetic_credit_data.csv",
            "total_samples": len(rows),
            "train_samples": len(train_rows),
            "test_samples": len(test_rows),
            "default_rate": round(sum(r["default_label"] for r in rows) / len(rows), 4),
            "protected_attributes_excluded": True,
            "excluded_note": "Age, gender, caste, religion, marital status, and postal code are excluded from scoring.",
        },
        "features": FEATURES,
        "scaler_mean": [round(m, 6) for m in means],
        "scaler_std": [round(s, 6) for s in stds],
        "weights": [round(w, 6) for w in weights],
        "bias": round(bias, 6),
        "global_feature_importance": global_importance,
        "explainability_method": "Exact Linear SHAP (phi_i = w_i * (x_i - mu_i) / sigma_i, base_value = bias)",
        "metrics": metrics,
    }

    model_path = models_dir / "credit_risk_model.json"
    model_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    metrics_path = eval_dir / "metrics.json"
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    # Also mirror into src/server/data/ so the live Express app can bundle/load it cleanly
    app_root = root.parent.parent
    live_data = app_root / "src" / "server" / "ml"
    live_data.mkdir(parents=True, exist_ok=True)
    (live_data / "credit_risk_model.json").write_text(json.dumps(artifact, indent=2), encoding="utf-8")

    print(f"Trained model saved to {model_path}")
    print(f"Metrics: {json.dumps(metrics)}")


if __name__ == "__main__":
    main()
