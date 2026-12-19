import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# Auto-load root .env for local runs (skipped when pytest sets STOCKBRIDGE_DB_PATH)
if "STOCKBRIDGE_DB_PATH" not in os.environ and "DATABASE_URL" not in os.environ:
    _env_file = Path(__file__).resolve().parents[2] / ".env"
    if _env_file.exists():
        for _ln in _env_file.read_text(encoding="utf-8").splitlines():
            _ln = _ln.strip()
            if _ln and not _ln.startswith("#") and "=" in _ln:
                _k, _v = _ln.split("=", 1)
                os.environ.setdefault(_k.strip(), _v.strip())
from db import get_connection, seed_database
from .models import (
    AffordabilityResult,
    CashFlowSummary,
    ExtractionRequest,
    ExtractionResponse,
    OptimizeOrderRequest,
    OptimizeOrderResponse,
)
from .services.anomaly import detect_anomalies
from .services.backtest import run_synthetic_backtest
from .services.cashflow import analyze_cashflow, compute_affordability
from .services.extraction import extract_invoice_items
from .services.llm_client import generate_grounded_explanation, generate_lender_reasoning
from .services.optimiser import optimize_order
from .services.triggers import get_merchant_trigger
from .db_routes import router as db_router

app = FastAPI(
    title="Paytm StockBridge AI Engine",
    description="AI Intelligence Service: Invoice OCR, Voice Parsing, Cash-Flow Forecasting, Affordability, and Constrained Order Optimisation",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(db_router)


@app.on_event("startup")
def on_startup() -> None:
    seed_database()


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "stockbridge-ai-engine"}


@app.post("/ai/extract-invoice", response_model=ExtractionResponse)
def api_extract_invoice(req: ExtractionRequest) -> ExtractionResponse:
    inv_num, items, confidence = extract_invoice_items(
        mode=req.mode,
        raw_text=req.raw_text,
        preset_id=req.preset_id,
        supplier_id=req.supplier_id,
        language=req.language,
    )
    if req.invoice_number:
        inv_num = req.invoice_number

    total_amount = round(sum(i.total for i in items), 2)
    conn = get_connection()
    sup = conn.execute("SELECT name FROM suppliers WHERE id = ?", (req.supplier_id,)).fetchone()
    conn.close()
    supplier_name = sup["name"] if sup else "Unverified Supplier"

    anomalies = detect_anomalies(
        merchant_id=req.merchant_id,
        invoice_number=inv_num,
        supplier_id=req.supplier_id,
        items=items,
        total_amount=total_amount,
    )

    return ExtractionResponse(
        invoice_number=inv_num,
        supplier_id=req.supplier_id,
        supplier_name=supplier_name,
        items=items,
        total_amount=total_amount,
        extraction_confidence=confidence,
        source_mode=req.mode,
        anomalies=anomalies,
    )


@app.get("/ai/triggers/{merchant_id}")
def api_triggers(merchant_id: str) -> dict:
    try:
        return get_merchant_trigger(merchant_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/ai/cashflow/{merchant_id}", response_model=CashFlowSummary)
def api_cashflow(merchant_id: str) -> CashFlowSummary:
    try:
        return analyze_cashflow(merchant_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.get("/ai/affordability/{merchant_id}", response_model=AffordabilityResult)
def api_affordability(merchant_id: str) -> AffordabilityResult:
    try:
        return compute_affordability(merchant_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@app.post("/ai/optimize-order", response_model=OptimizeOrderResponse)
def api_optimize_order(req: OptimizeOrderRequest) -> OptimizeOrderResponse:
    safe_limit = req.safe_loan_limit
    if safe_limit is None:
        try:
            aff = compute_affordability(req.merchant_id)
            safe_limit = aff.recommended_safe_loan
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    return optimize_order(
        items=req.items,
        own_funds=req.own_funds,
        safe_loan_limit=safe_limit,
    )


@app.post("/ai/explain-offer")
def api_explain_offer(payload: dict) -> dict:
    text, source = generate_grounded_explanation(
        language=payload.get("language", "hi"),
        original_total=float(payload.get("original_total", 0)),
        own_funds=float(payload.get("own_funds", 0)),
        optimised_total=float(payload.get("optimised_total", 0)),
        optimised_loan=float(payload.get("optimised_loan", 0)),
        savings_amount=float(payload.get("savings_amount", 0)),
        reduction_pct=float(payload.get("reduction_pct", 0)),
        tenure_days=int(payload.get("tenure_days", 45)),
    )
    return {"language": payload.get("language", "hi"), "explanation": text, "source": source}


@app.post("/ai/lender-reasoning")
def api_lender_reasoning(payload: dict) -> dict:
    summary, source = generate_lender_reasoning(
        merchant_name=str(payload.get("merchant_name", "Merchant")),
        avg_daily_inflow=float(payload.get("avg_daily_inflow", 0)),
        net_surplus=float(payload.get("net_surplus", 0)),
        safe_loan_limit=float(payload.get("safe_loan_limit", 0)),
        optimised_loan=float(payload.get("optimised_loan", 0)),
        savings_amount=float(payload.get("savings_amount", 0)),
        anomaly_count=int(payload.get("anomaly_count", 0)),
    )
    return {"summary": summary, "source": source}


@app.get("/ai/backtest")
def api_backtest() -> dict:
    return run_synthetic_backtest()
