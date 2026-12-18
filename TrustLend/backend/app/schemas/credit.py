from pydantic import BaseModel, Field


class CreditRiskRequest(BaseModel):
    monthly_income: float = Field(..., gt=0)
    monthly_expenses: float = Field(..., ge=0)
    existing_debt: float = Field(0, ge=0)
    employment_duration_months: int = Field(0, ge=0, le=600)
    repayment_history_score: float = Field(78.0, ge=0, le=100)
    missed_payments: int = Field(0, ge=0, le=30)
    requested_loan_amount: float = Field(..., gt=0)
    loan_tenure_months: int = Field(..., ge=3, le=360)
    benchmark_rate_pct: float = Field(10.5, ge=2.0, le=36.0)


class ShapContribution(BaseModel):
    feature: str
    value: float
    shap_value: float
    impact: str


class CreditRiskResponse(BaseModel):
    model_name: str
    model_version: str
    default_probability: float
    credit_score: int
    risk_category: str
    debt_to_income_ratio: float
    estimated_emi: int
    max_safe_emi: int
    shap_contributions: list[ShapContribution]
