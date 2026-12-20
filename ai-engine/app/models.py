from typing import Literal, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class InvoiceItem(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    id: str
    name: str = Field(min_length=1, max_length=120)
    qty: int = Field(ge=1, le=10000)
    unit_price: float = Field(ge=0, le=500000)
    total: float = Field(ge=0)
    priority: str = Field(default="essential", pattern="^(essential|high_margin|festival|optional)$")
    margin_pct: float = Field(default=15.0, ge=0, le=100)


class ExtractionRequest(BaseModel):
    merchant_id: str = "M-RAMESH-001"
    mode: str = Field(default="invoice", pattern="^(invoice|voice|preset)$")
    raw_text: Optional[str] = Field(default=None, max_length=8000)
    language: str = "hi"
    supplier_id: str = "SUP-001"
    invoice_number: Optional[str] = None
    preset_id: Optional[str] = None


class AnomalyFlag(BaseModel):
    code: str
    severity: str  # low | medium | high
    message: str


class ExtractionResponse(BaseModel):
    invoice_number: str
    supplier_id: str
    supplier_name: str
    items: List[InvoiceItem]
    total_amount: float
    extraction_confidence: float
    source_mode: str
    extraction_provider: str = "preset"
    transcript: Optional[str] = None
    anomalies: List[AnomalyFlag] = []


class ImageExtractionRequest(BaseModel):
    merchant_id: str = "M-RAMESH-001"
    supplier_id: str = "SUP-001"
    language: str = "hi"
    image_base64: str = Field(max_length=7_500_000)
    mime_type: str = Field(default="image/jpeg", pattern="^image/(jpeg|jpg|png|webp)$")


class AudioExtractionRequest(BaseModel):
    merchant_id: str = "M-RAMESH-001"
    supplier_id: str = "SUP-001"
    language: str = "hi"
    audio_base64: str = Field(max_length=10_000_000)
    mime_type: str = "audio/webm"


class CashFlowSummary(BaseModel):
    merchant_id: str
    days_analyzed: int
    avg_daily_inflow: float
    monthly_projected_inflow: float
    volatility_cv: float
    conservative_monthly_inflow: float
    stated_obligations: float
    net_monthly_surplus: float


class AffordabilityResult(BaseModel):
    merchant_id: str
    safe_loan_min: float
    safe_loan_max: float
    recommended_safe_loan: float
    recommended_tenure_days: int = 45
    projected_daily_deduction_pct: float = 0.0
    eligibility_status: str = "ELIGIBLE_FOR_REVIEW"
    risk_band: str
    reasons: List[str]


class OptimizeOrderRequest(BaseModel):
    tenure_days: Optional[Literal[30,45,60]] = None
    model_config = ConfigDict(allow_inf_nan=False)
    merchant_id: str
    supplier_id: str = "SUP-001"
    invoice_number: str
    own_funds: float = Field(ge=0, le=100000000)
    items: List[InvoiceItem] = Field(max_length=50)
    safe_loan_limit: Optional[float] = Field(default=None, ge=0, le=100000000)


class OptimisedItem(BaseModel):
    id: str
    name: str
    original_qty: int
    optimised_qty: int
    unit_price: float
    original_total: float
    optimised_total: float
    priority: str
    margin_pct: float
    action: str  # kept | reduced | deferred


class OptimizeOrderResponse(BaseModel):
    snapshot_id: Optional[str] = None
    original_total: float
    own_funds: float
    requested_loan: float
    safe_loan_limit: float
    optimised_total: float
    optimised_loan: float
    savings_amount: float
    borrowing_reduction_pct: float
    optimised_items: List[OptimisedItem]
    explanations: List[str]
    needs_optimisation: bool


class AgentTurnRequest(BaseModel):
    merchant_id: str = "M-RAMESH-001"
    session_id: Optional[str] = None
    language: str = "hi"
    text: Optional[str] = Field(default=None, max_length=2000)
    audio_base64: Optional[str] = Field(default=None, max_length=10_000_000)
    mime_type: str = "audio/webm"
    consent_granted: Optional[bool] = None
    own_funds: Optional[float] = Field(default=None, ge=0, le=100000000)
    action: Optional[str] = None  # start | confirm_reminder | confirm_financing | slow_day_sim


class AgentTurnResponse(BaseModel):
    session_id: str
    merchant_id: str
    transcript: str
    stt_provider: str
    reply_text: str
    reply_audio_b64: Optional[str] = None
    tts_provider: str = "text_only"
    stage: str
    consent_granted: bool
    tools_called: List[str] = []
    cards: dict = {}
    suggested_replies: List[str] = []
