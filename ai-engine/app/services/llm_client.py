import hashlib
import json
import os
import re
from collections import OrderedDict
from typing import Any, Dict, List, Optional, Set, Tuple
import httpx
from ..models import InvoiceItem


_CACHE: OrderedDict[str, Any] = OrderedDict()

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

HINDI_NUMBER_WORDS = {
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5,
    "छह": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10,
    "पंद्रह": 15, "बीस": 20, "पच्चीस": 25, "तीस": 30, "पैंतालीस": 45, "साठ": 60,
}


def _get_config() -> Dict[str, Any]:
    api_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    kill_switch = os.environ.get("AI_KILL_SWITCH", "false").lower() == "true"
    demo_mode = os.environ.get("AI_DEMO_MODE", "true" if not api_key else "false").lower() == "true"
    return {
        "api_key": api_key,
        "kill_switch": kill_switch,
        "demo_mode": demo_mode,
        "model_fast": os.environ.get("AI_MODEL_FAST", "claude-haiku-5-5"),
        "model_strong": os.environ.get("AI_MODEL_STRONG", "claude-sonnet-5-5"),
        "max_cache": int(os.environ.get("AI_MAX_CACHE_ENTRIES", "256")),
    }


def _cache_get(key: str) -> Optional[Any]:
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    return None


def _cache_set(key: str, value: Any, max_entries: int) -> None:
    _CACHE[key] = value
    _CACHE.move_to_end(key)
    while len(_CACHE) > max_entries:
        _CACHE.popitem(last=False)


def normalize_indic_numbers(text: str) -> List[float]:
    """Extract numeric values from Hindi/Marathi/English text, normalizing Devanagari digits & scale words."""
    normalized = text.translate(DEVANAGARI_DIGITS)
    # Replace Indian number words with digits
    for word, val in HINDI_NUMBER_WORDS.items():
        normalized = re.sub(rf"\b{re.escape(word)}\b", str(val), normalized)

    # Remove commas inside numbers (e.g., 18,000 -> 18000)
    normalized = re.sub(r"(?<=\d),(?=\d)", "", normalized)

    # Handle scale words: "<num> हज़ार" / "<num> हजार" -> num * 1000, "<num> लाख" -> num * 100000
    def _scale_match(m: re.Match, factor: float) -> str:
        return str(float(m.group(1)) * factor)

    normalized = re.sub(r"(\d+(?:\.\d+)?)\s*(?:हज़ार|हजार|thousand|k)\b", lambda m: _scale_match(m, 1000.0), normalized, flags=re.IGNORECASE)
    normalized = re.sub(r"(\d+(?:\.\d+)?)\s*(?:लाख|lakh)\b", lambda m: _scale_match(m, 100000.0), normalized, flags=re.IGNORECASE)

    nums: List[float] = []
    for raw in re.findall(r"\d+(?:\.\d+)?", normalized):
        try:
            nums.append(float(raw))
        except ValueError:
            continue
    return nums


def verify_numbers_grounded(text: str, allowed_numbers: Set[float], tolerance: float = 1.0) -> bool:
    """Ensure every number mentioned in LLM-generated explanation matches a deterministic value."""
    extracted = normalize_indic_numbers(text)
    if not extracted:
        return False
    for num in extracted:
        if any(abs(num - allowed) <= tolerance for allowed in allowed_numbers):
            continue
        return False
    return True


def _call_anthropic(model: str, system_prompt: str, user_prompt: str, max_tokens: int = 600) -> Optional[str]:
    cfg = _get_config()
    if cfg["kill_switch"] or cfg["demo_mode"] or not cfg["api_key"]:
        return None

    cache_key = hashlib.sha256(f"{model}|{system_prompt}|{user_prompt}".encode("utf-8")).hexdigest()
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": cfg["api_key"],
                    "anthropic-version": "2023-06-01",
                    "content-type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": max_tokens,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                },
            )
            if resp.status_code != 200:
                return None
            data = resp.json()
            text = "".join(block.get("text", "") for block in data.get("content", []) if block.get("type") == "text")
            if text:
                _cache_set(cache_key, text, cfg["max_cache"])
            return text or None
    except Exception:
        return None


def extract_items_with_llm(mode: str, raw_text: str, language: str = "hi") -> Optional[List[InvoiceItem]]:
    """Use fast Claude model to extract structured line items; always recompute totals in code."""
    cfg = _get_config()
    system_prompt = (
        "You extract wholesale kirana/MSME order items into strict JSON. "
        "Return ONLY a JSON array of objects with keys: name (string), qty (int >= 1), "
        "unit_price (number >= 0), priority (one of: essential, high_margin, festival, optional), margin_pct (number 0-100)."
    )
    user_prompt = f"Mode: {mode}\nLanguage: {language}\nInput:\n{raw_text[:4000]}"
    raw_out = _call_anthropic(cfg["model_fast"], system_prompt, user_prompt, max_tokens=800)
    if not raw_out:
        return None

    try:
        match = re.search(r"\[.*\]", raw_out, re.DOTALL)
        if not match:
            return None
        parsed = json.loads(match.group(0))
        if not isinstance(parsed, list):
            return None

        items: List[InvoiceItem] = []
        for idx, row in enumerate(parsed[:50], start=1):
            qty = max(1, min(10000, int(row.get("qty", 1))))
            unit_price = max(0.0, min(500000.0, float(row.get("unit_price", 0.0))))
            prio = row.get("priority", "high_margin")
            if prio not in ("essential", "high_margin", "festival", "optional"):
                prio = "high_margin"
            margin = max(0.0, min(100.0, float(row.get("margin_pct", 16.0))))
            name = str(row.get("name", f"Item {idx}")).strip()[:120] or f"Item {idx}"
            # Recompute total deterministically in code — never trust LLM arithmetic
            total = round(qty * unit_price, 2)
            items.append(
                InvoiceItem(
                    id=f"llm-{idx}",
                    name=name,
                    qty=qty,
                    unit_price=unit_price,
                    total=total,
                    priority=prio,
                    margin_pct=margin,
                )
            )
        return items or None
    except Exception:
        return None


def generate_grounded_explanation(
    language: str,
    original_total: float,
    own_funds: float,
    optimised_total: float,
    optimised_loan: float,
    savings_amount: float,
    reduction_pct: float,
    tenure_days: int = 45,
) -> Tuple[str, str]:
    """Generate a Hindi or Marathi merchant explanation grounded in deterministic numbers."""
    lang = language if language in ("hi", "mr") else "hi"
    allowed: Set[float] = {
        round(original_total, 2),
        round(own_funds, 2),
        round(optimised_total, 2),
        round(optimised_loan, 2),
        round(savings_amount, 2),
        round(reduction_pct, 1),
        float(tenure_days),
    }

    if lang == "mr":
        fallback = (
            f"तुमच्या ₹{original_total:,.0f} च्या ऑर्डरपैकी आवश्यक माल सुरक्षित ठेवून ₹{optimised_total:,.0f} ची ऑर्डर तयार केली आहे. "
            f"₹{own_funds:,.0f} स्वतःचे पैसे आणि ₹{optimised_loan:,.0f} सुरक्षित कर्ज ({tenure_days} दिवस) वापरून तुम्ही ₹{savings_amount:,.0f} ({reduction_pct}% कमी कर्ज) वाचवले आहेत."
        )
    else:
        fallback = (
            f"आपके ₹{original_total:,.0f} के ऑर्डर में से जरूरी सामान को 100% सुरक्षित रखकर ₹{optimised_total:,.0f} की योजना बनाई गई है। "
            f"₹{own_funds:,.0f} आपकी अपनी पूंजी और ₹{optimised_loan:,.0f} सुरक्षित ऋण ({tenure_days} दिन) से आपने ₹{savings_amount:,.0f} ({reduction_pct}% कम उधार) बचाए हैं।"
        )

    cfg = _get_config()
    lang_name = "Marathi" if lang == "mr" else "Hindi"
    system_prompt = (
        f"Write a 2-sentence clear, friendly {lang_name} explanation for a kirana merchant. "
        "Use ONLY the exact numbers provided. Do not invent any other numbers, rates, or dates."
    )
    user_prompt = (
        f"Original order: {original_total:.0f}, Own funds: {own_funds:.0f}, "
        f"Optimised order: {optimised_total:.0f}, Safe loan: {optimised_loan:.0f}, "
        f"Debt saved: {savings_amount:.0f}, Reduction pct: {reduction_pct:.1f}, Tenure days: {tenure_days}"
    )

    llm_text = _call_anthropic(cfg["model_strong"], system_prompt, user_prompt, max_tokens=250)
    if llm_text and verify_numbers_grounded(llm_text, allowed):
        return llm_text.strip(), "llm"
    return fallback, "deterministic_template"


def generate_lender_reasoning(
    merchant_name: str,
    avg_daily_inflow: float,
    net_surplus: float,
    safe_loan_limit: float,
    optimised_loan: float,
    savings_amount: float,
    anomaly_count: int,
) -> Tuple[str, str]:
    """Generate a concise lender-side underwriting summary grounded in computed metrics."""
    fallback = (
        f"{merchant_name} shows ₹{avg_daily_inflow:,.0f}/day avg QR inflow and ₹{net_surplus:,.0f}/mo net surplus. "
        f"Surplus-capped ceiling is ₹{safe_loan_limit:,.0f}; optimised facility of ₹{optimised_loan:,.0f} avoids ₹{savings_amount:,.0f} excess debt "
        f"with {anomaly_count} anomaly flag(s)."
    )
    allowed: Set[float] = {
        round(avg_daily_inflow, 2),
        round(net_surplus, 2),
        round(safe_loan_limit, 2),
        round(optimised_loan, 2),
        round(savings_amount, 2),
        float(anomaly_count),
    }
    cfg = _get_config()
    system_prompt = "Write a 2-sentence concise NBFC credit underwriting summary using ONLY the provided numbers."
    user_prompt = (
        f"Merchant: {merchant_name}, Avg daily QR: {avg_daily_inflow:.0f}, Net monthly surplus: {net_surplus:.0f}, "
        f"Safe limit: {safe_loan_limit:.0f}, Optimised loan: {optimised_loan:.0f}, Saved: {savings_amount:.0f}, Anomalies: {anomaly_count}"
    )
    llm_text = _call_anthropic(cfg["model_strong"], system_prompt, user_prompt, max_tokens=200)
    if llm_text and verify_numbers_grounded(llm_text, allowed):
        return llm_text.strip(), "llm"
    return fallback, "deterministic_template"
