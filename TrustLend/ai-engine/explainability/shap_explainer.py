"""
Exact Linear SHAP Explainer for TrustLend's L2-Regularized Logistic Regression Model.
For a standardized linear model logit(x) = b + sum_i w_i * (x_i - mu_i) / sigma_i,
the exact Shapley attribution in log-odds space under independent features is:
    phi_i(x) = w_i * (x_i - mu_i) / sigma_i
so sum_i phi_i(x) + b == logit(x) (exact local accuracy property).
"""

import json
import math
from pathlib import Path
from typing import Any

MODEL_PATH = Path(__file__).resolve().parents[1] / "models" / "credit_risk_model.json"


def explain_instance(feature_map: dict[str, float]) -> dict[str, Any]:
    with MODEL_PATH.open("r", encoding="utf-8") as fh:
        model = json.load(fh)

    base = float(model["bias"])
    total = base
    rows = []
    for i, feat in enumerate(model["features"]):
        x = float(feature_map[feat])
        z = (x - model["scaler_mean"][i]) / model["scaler_std"][i]
        phi = model["weights"][i] * z
        total += phi
        rows.append({"feature": feat, "value": x, "shap_value": round(phi, 6)})

    prob = 1.0 / (1.0 + math.exp(-total))
    rows.sort(key=lambda r: abs(r["shap_value"]), reverse=True)
    return {
        "base_log_odds": round(base, 6),
        "predicted_log_odds": round(total, 6),
        "default_probability": round(prob, 6),
        "attributions": rows,
    }
