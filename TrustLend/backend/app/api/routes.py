from fastapi import APIRouter
from app.schemas.credit import CreditRiskRequest, CreditRiskResponse
from app.services.ml_service import predict_credit_risk

router = APIRouter()


@router.post("/credit/predict", response_model=CreditRiskResponse)
def score_application(body: CreditRiskRequest) -> CreditRiskResponse:
    return CreditRiskResponse(**predict_credit_risk(body.model_dump()))
