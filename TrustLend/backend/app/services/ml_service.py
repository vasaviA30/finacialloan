import json
import math
import os
from pathlib import Path
from typing import Any

DEFAULT_MODEL_PATH = Path(__file__).resolve().parents[3] / "ai-engine" / "models" / "credit_risk_model.json"


def _load_model() -> dict[str, Any]:
    path = Path(os.getenv("MODEL_ARTIFACT_PATH", str(DEFAULT_MODEL_PATH)))
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _sigmoid(z: float) -> float:
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-min(z, 60.0)))
    ez = math.exp(max(z, -60.0))
    return ez / (1.0 + ez)


def predict_credit_risk(payload: dict[str, Any]) -> dict[str, Any]:
    model = _load_model()
    income = max(1.0, float(payload["monthly_income"]))
    expenses = max(0.0, float(payload["monthly_expenses"]))
    existing_debt = max(0.0, float(payload["existing_debt"]))
    tenure = max(3, int(payload["loan_tenure_months"]))
    amount = max(1000.0, float(payload["requested_loan_amount"]))
    rate = float(payload.get("benchmark_rate_pct", 10.5))

    r = rate / 12.0 / 100.0
    factor = (1.0 + r) ** tenure
    estimated_emi = (amount * r * factor) / (factor - 1.0)
    existing_monthly = existing_debt * 0.028
    dti = min(2.5, (existing_monthly + estimated_emi) / income)
    disposable = max(0.0, income - expenses - existing_monthly)
    max_safe_emi = round(min(disposable * 0.65, income * 0.45))

    features = {
        "monthly_income": income,
        "monthly_expenses": expenses,
        "existing_debt": existing_debt,
        "debt_to_income_ratio": round(dti, 4),
        "employment_duration_months": float(payload["employment_duration_months"]),
        "repayment_history_score": float(payload["repayment_history_score"]),
        "missed_payments": float(payload["missed_payments"]),
        "requested_loan_amount": amount,
        "loan_tenure_months": float(tenure),
    }

    logit = float(model["bias"])
    contributions = []
    for idx, name in enumerate(model["features"]):
        val = features[name]
        z = (val - model["scaler_mean"][idx]) / model["scaler_std"][idx]
        phi = model["weights"][idx] * z
        logit += phi
        contributions.append(
            {
                "feature": name,
                "value": val,
                "shap_value": round(phi, 4),
                "impact": "positive" if phi <= 0 else "negative",
            }
        )

    prob = round(_sigmoid(logit), 5)
    score = round(max(300.0, min(900.0, 900.0 - prob * 600.0)))
    category = "Low Risk" if prob < 0.30 else ("High Risk" if prob >= 0.58 else "Moderate Risk")

    return {
        "model_name": model["model_name"],
        "model_version": model["model_version"],
        "default_probability": prob,
        "credit_score": score,
        "risk_category": category,
        "debt_to_income_ratio": round(dti, 4),
        "estimated_emi": round(estimated_emi),
        "max_safe_emi": max_safe_emi,
        "shap_contributions": contributions,
    }
