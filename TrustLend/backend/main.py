"""
TrustLend Standalone FastAPI Reference Service
----------------------------------------------
Provides an optional Python FastAPI microservice exposing the trained
credit-risk scoring model, exact linear SHAP explainability, and honest
health/readiness endpoints. All secrets are supplied via environment variables.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import os

from app.api.routes import router as api_router

app = FastAPI(
    title="TrustLend AI & Governance Reference API",
    version="1.0.0",
    description="AI-Powered Blockchain-Based Smart Lending & Financial Trust Platform (LBRCE CSE).",
)

allowed_origins = [
    o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(api_router, prefix="/api/v1")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "trustlend-fastapi"}
