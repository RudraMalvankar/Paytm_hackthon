from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from ..db import get_connection, seed_database
from .models import (
    AffordabilityResult,
    CashFlowSummary,
    ExtractionRequest,
    ExtractionResponse,
    OptimizeOrderRequest,
    OptimizeOrderResponse,
)
from .services.anomaly import detect_anomalies
from .services.cashflow import analyze_cashflow, compute_affordability
from .services.extraction import extract_invoice_items
from .services.optimiser import optimize_order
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
    )
    if req.invoice_number:
        inv_num = req.invoice_number

    total_amount = round(sum(i.total for i in items), 2)
    conn = get_connection()
    sup = conn.execute("SELECT name FROM suppliers WHERE id = ?", (req.supplier_id,)).fetchone()
    conn.close()
    supplier_name = sup["name"] if sup else "Unverified Supplier"

    anomalies = detect_anomalies(
        merchant_id="M-RAMESH-001",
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
