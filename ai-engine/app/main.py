import os
import uuid
from pathlib import Path
from fastapi import FastAPI, HTTPException
from starlette.responses import JSONResponse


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
    AgentTurnRequest,
    AgentTurnResponse,
    AudioExtractionRequest,
    CashFlowSummary,
    ExtractionRequest,
    ExtractionResponse,
    ImageExtractionRequest,
    OptimizeOrderRequest,
    OptimizeOrderResponse,
)
from .services.snapshots import save_snapshot
from .services.anomaly import detect_anomalies
from .services.backtest import run_synthetic_backtest
from .services.cashflow import analyze_cashflow, compute_affordability, inventory_ceiling
from .services.extraction import extract_invoice_items
from .services.llm_client import (
    extract_items_from_image,
    generate_grounded_explanation,
    generate_lender_reasoning,
    synthesize_speech,
    transcribe_audio,
)
from .services.agent import run_agent_turn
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
    allow_origins=[
        o.strip()
        for o in os.environ.get(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173",
        ).split(",")
        if o.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.exception_handler(ValueError)
async def invalid_input(request, exc):
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.middleware("http")
async def internal_access(request, call_next):
    if request.url.path == "/health":
        return await call_next(request)
    token = os.environ.get("INTERNAL_API_TOKEN", "local-demo-internal-token")
    if os.environ.get("APP_ENV") == "production" and token == "local-demo-internal-token":
        return JSONResponse({"detail": "Internal service authentication is not configured"}, status_code=503)
    if request.headers.get("x-internal-token") != token:
        return JSONResponse({"detail": "Internal authentication required"}, status_code=401)
    role = request.headers.get("x-actor-role")
    actor = request.headers.get("x-actor-id")
    if role not in ("merchant", "lender", "admin") or not actor:
        return JSONResponse({"detail": "Verified actor required"}, status_code=401)
    path = request.url.path
    if role == "lender" and request.method == "POST" and not (path.endswith("/decide") or path.endswith("/simulate-pay") or path == "/ai/lender-reasoning"):
        return JSONResponse({"detail": "Merchant action required"}, status_code=403)
    if role == "merchant":
        import re
        match = re.search(r"/(?:merchants|cashflow|affordability|triggers)/([^/]+)", path)
        body = await request.json() if request.method == "POST" and request.headers.get("content-type", "").startswith("application/json") and await request.body() else {}
        if not isinstance(body, dict):
            return JSONResponse({"detail":"Object body required"},status_code=422)
        targets = [body.get("merchant_id"), match.group(1) if match else None]
        if any(target and target != actor for target in targets):
            return JSONResponse({"detail": "Merchant ownership mismatch"}, status_code=403)
        if path.startswith(("/db/payouts", "/db/repayments", "/db/audit-logs")) or path == "/db/applications" and request.method == "GET" or path.endswith("/decide"):
            return JSONResponse({"detail": "Lender role required"}, status_code=403)
    return await call_next(request)


from .ingestion import router as signal_router
from .business import router as business_router
from .profile_routes import router as profile_router
app.include_router(profile_router)
app.include_router(business_router)
app.include_router(signal_router)
app.include_router(db_router)


@app.on_event("startup")
def on_startup() -> None:
    seed_database()


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "stockbridge-ai-engine"}


def _build_extraction_response(
    merchant_id: str,
    supplier_id: str,
    inv_num: str,
    items: list,
    confidence: float,
    source_mode: str,
    provider: str,
    transcript: str | None = None,
) -> ExtractionResponse:
    total_amount = round(sum(i.total for i in items), 2)
    conn = get_connection()
    sup = conn.execute("SELECT name FROM suppliers WHERE id = ?", (supplier_id,)).fetchone()
    conn.close()
    supplier_name = sup["name"] if sup else "Unverified Supplier"

    anomalies = detect_anomalies(
        merchant_id=merchant_id,
        invoice_number=inv_num,
        supplier_id=supplier_id,
        items=items,
        total_amount=total_amount,
    )

    return ExtractionResponse(
        invoice_number=inv_num,
        supplier_id=supplier_id,
        supplier_name=supplier_name,
        items=items,
        total_amount=total_amount,
        extraction_confidence=confidence,
        source_mode=source_mode,
        extraction_provider=provider,
        transcript=transcript,
        anomalies=anomalies,
    )


@app.post("/ai/extract-invoice", response_model=ExtractionResponse)
def api_extract_invoice(req: ExtractionRequest) -> ExtractionResponse:
    inv_num, items, confidence, provider = extract_invoice_items(
        mode=req.mode,
        raw_text=req.raw_text,
        preset_id=req.preset_id,
        supplier_id=req.supplier_id,
        language=req.language,
    )
    if req.invoice_number:
        inv_num = req.invoice_number

    return _build_extraction_response(
        merchant_id=req.merchant_id,
        supplier_id=req.supplier_id,
        inv_num=inv_num,
        items=items,
        confidence=confidence,
        source_mode=req.mode,
        provider=provider,
    )


@app.post("/ai/extract-invoice-image", response_model=ExtractionResponse)
def api_extract_invoice_image(req: ImageExtractionRequest) -> ExtractionResponse:
    items, provider = extract_items_from_image(req.image_base64, req.mime_type, req.language)
    if not items:
        raise HTTPException(
            status_code=503,
            detail="Live Vision OCR requires OPENAI_API_KEY (and AI_DEMO_MODE=false) with a readable invoice image.",
        )
    inv_num = f"IMG-{uuid.uuid4().hex[:6].upper()}"
    return _build_extraction_response(
        merchant_id=req.merchant_id,
        supplier_id=req.supplier_id,
        inv_num=inv_num,
        items=items,
        confidence=0.94,
        source_mode="image_ocr",
        provider=provider,
    )


@app.post("/ai/extract-invoice-audio", response_model=ExtractionResponse)
def api_extract_invoice_audio(req: AudioExtractionRequest) -> ExtractionResponse:
    transcript, stt_source = transcribe_audio(req.audio_base64, req.mime_type, req.language)
    if not transcript:
        raise HTTPException(
            status_code=503,
            detail="Live STT requires ELEVENLABS_API_KEY or OPENAI_API_KEY (and AI_DEMO_MODE=false) with a valid audio recording.",
        )
    inv_num, items, confidence, provider = extract_invoice_items(
        mode="voice",
        raw_text=transcript,
        preset_id=None,
        supplier_id=req.supplier_id,
        language=req.language,
    )
    return _build_extraction_response(
        merchant_id=req.merchant_id,
        supplier_id=req.supplier_id,
        inv_num=inv_num,
        items=items,
        confidence=confidence,
        source_mode="voice_audio",
        provider=provider,
        transcript=transcript,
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
    try:
        safe_limit = inventory_ceiling(req.merchant_id, req.tenure_days)
        if req.safe_loan_limit is not None:
            safe_limit = min(safe_limit, req.safe_loan_limit)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

    try:
        result = optimize_order(items=req.items, own_funds=req.own_funds, safe_loan_limit=safe_limit)
        result.snapshot_id = save_snapshot(req, result)
        return result
    except ValueError as exc:
        raise HTTPException(422, str(exc))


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


@app.post("/ai/speak")
def api_speak(payload: dict) -> dict:
    text = str(payload.get("text", "")).strip()
    language = str(payload.get("language", "hi"))
    if not text:
        raise HTTPException(status_code=400, detail="Text is required for speech synthesis.")
    audio_b64, provider = synthesize_speech(text, language)
    if not audio_b64:
        raise HTTPException(status_code=503, detail="Live TTS unavailable; use browser speech fallback.")
    return {"audio_base64": audio_b64, "mime_type": "audio/mpeg", "provider": provider}


@app.post("/ai/agent/turn", response_model=AgentTurnResponse)
def api_agent_turn(req: AgentTurnRequest) -> AgentTurnResponse:
    try:
        return run_agent_turn(req)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
