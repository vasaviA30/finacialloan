"""
TrustLend Scikit-learn & SHAP Reference Trainer
-----------------------------------------------
Run this script in a Python environment with scikit-learn, pandas, numpy,
joblib, and shap installed to train a RandomForest / LogisticRegression model
and export a joblib pipeline + SHAP explainer alongside the JSON artifact.

Usage:
    pip install -r ../requirements.txt
    python train_sklearn.py
"""

from pathlib import Path
import json
import joblib
import numpy as np
import pandas as pd
import shap
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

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


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    df = pd.read_csv(root / "data" / "synthetic_credit_data.csv")
    X = df[FEATURES]
    y = df["default_label"].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    preprocessor = ColumnTransformer([("num", StandardScaler(), FEATURES)])

    rf_pipe = Pipeline([
        ("prep", preprocessor),
        ("clf", RandomForestClassifier(n_estimators=250, max_depth=10, class_weight="balanced", random_state=42)),
    ])
    lr_pipe = Pipeline([
        ("prep", preprocessor),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", C=1.0, random_state=42)),
    ])

    rf_pipe.fit(X_train, y_train)
    lr_pipe.fit(X_train, y_train)

    for name, pipe in [("random_forest", rf_pipe), ("logistic_regression", lr_pipe)]:
        probs = pipe.predict_proba(X_test)[:, 1]
        preds = (probs >= 0.5).astype(int)
        tn, fp, fn, tp = confusion_matrix(y_test, preds).ravel()
        report = {
            "model": name,
            "accuracy": round(float(accuracy_score(y_test, preds)), 4),
            "precision": round(float(precision_score(y_test, preds)), 4),
            "recall": round(float(recall_score(y_test, preds)), 4),
            "f1_score": round(float(f1_score(y_test, preds)), 4),
            "roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
            "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        }
        print(json.dumps(report))

    joblib.dump(rf_pipe, root / "models" / "credit_risk_rf.joblib")
    joblib.dump(lr_pipe, root / "models" / "credit_risk_lr.joblib")

    explainer = shap.TreeExplainer(rf_pipe.named_steps["clf"])
    X_sample = rf_pipe.named_steps["prep"].transform(X_test.iloc[:50])
    shap_vals = explainer.shap_values(X_sample)
    print(f"Saved joblib models and verified SHAP values shape: {np.array(shap_vals).shape}")


if __name__ == "__main__":
    main()
