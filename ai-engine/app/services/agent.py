import json
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Set, Tuple

from db import get_connection, log_audit
from ..models import AgentTurnRequest, AgentTurnResponse, InvoiceItem
from .cashflow import analyze_cashflow, compute_affordability
from .consent import latest_consent
from .llm_client import (
    _call_llm_text,
    synthesize_speech,
    transcribe_audio,
    verify_numbers_grounded,
)
from .optimiser import optimize_order
from .triggers import get_merchant_trigger

_SESSIONS: Dict[str, Dict[str, Any]] = {}


def _get_or_create_session(merchant_id: str, session_id: Optional[str]) -> Tuple[str, Dict[str, Any]]:
    sid = session_id or f"AG-{uuid.uuid4().hex[:10].upper()}"
    if sid not in _SESSIONS:
        _SESSIONS[sid] = {
            "merchant_id": merchant_id,
            "stage": "greeting",
            "working_items": [],
            "last_optimisation": None,
            "pending_action": None,
            "festival": None,
        }
    return sid, _SESSIONS[sid]


def _record_dpdp_consent(merchant_id: str, granted: bool) -> None:
    conn = get_connection()
    cid = f"CON-{uuid.uuid4().hex[:8].upper()}"
    now_iso = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO consent_records (id, merchant_id, scope, granted, granted_at) VALUES (?, ?, 'PAYTM_UPI_QR_HISTORY_60D', ?, ?)",
        (cid, merchant_id, 1 if granted else 0, now_iso),
    )
    conn.commit()
    conn.close()
    log_audit("merchant", merchant_id, "CONSENT_UPDATED", "consent", cid, {"granted": granted, "via": "voice_agent"})


def _load_past_invoice_prices(merchant_id: str) -> Dict[str, float]:
    """Extract unit prices from the merchant's previous invoices for Tier-1 price resolution."""
    conn = get_connection()
    rows = conn.execute(
        "SELECT items_json FROM credit_applications WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 5",
        (merchant_id,),
    ).fetchall()
    conn.close()
    prices: Dict[str, float] = {}
    for r in rows:
        try:
            for item in json.loads(r["items_json"] or "[]"):
                name = (item.get("name") or "").strip().lower()
                if name and item.get("unit_price"):
                    prices.setdefault(name, float(item["unit_price"]))
        except Exception:
            continue
    return prices


def _suggest_stock_list(merchant_id: str, festival_name: str) -> List[Dict[str, Any]]:
    """Build festival stock list from past invoices + seeded wholesaler catalog."""
    tag = "holi" if "holi" in festival_name.lower() else "sankranti"
    past_prices = _load_past_invoice_prices(merchant_id)

    conn = get_connection()
    rows = conn.execute(
        """
        SELECT c.*, s.name AS supplier_name, s.upi_vpa AS supplier_upi
        FROM supplier_catalog c
        JOIN suppliers s ON c.supplier_id = s.id
        WHERE c.festival_tag = ? OR c.festival_tag = 'weekly'
        ORDER BY c.id
        LIMIT 6
        """,
        (tag,),
    ).fetchall()
    conn.close()

    default_qty = {
        "CAT-001": 15,  # Til 15kg
        "CAT-002": 20,  # Gud 20kg
        "CAT-003": 4,   # Oil 4 tins
        "CAT-004": 6,   # Dal/Rice 6 bags
        "CAT-005": 8,   # Dry fruits 8 boxes
        "CAT-006": 10,  # Biscuits/tea 10 packs
    }
    items: List[Dict[str, Any]] = []
    for r in rows:
        name = r["item_name"]
        qty = default_qty.get(r["id"], 5)
        past_price = past_prices.get(name.lower())
        unit_price = past_price if past_price is not None else float(r["unit_price"])
        price_source = "last_invoice" if past_price is not None else "supplier_catalog"
        items.append({
            "id": r["id"],
            "name": name,
            "unit": r["unit"],
            "qty": qty,
            "unit_price": unit_price,
            "total": round(qty * unit_price, 2),
            "priority": r["priority"],
            "margin_pct": float(r["margin_pct"]),
            "supplier_id": r["supplier_id"],
            "supplier_name": r["supplier_name"],
            "supplier_upi": r["supplier_upi"],
            "price_source": price_source,
        })
    return items


def _apply_voice_item_overrides(text: str, items: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Detect spoken qty/price updates like '15 kilo til' or 'gud 60 rupaye'."""
    changes: List[str] = []
    lower = text.lower()
    if not items:
        return items, changes

    for item in items:
        item_words = [w for w in re.split(r"[\s/()&,]+", item["name"].lower()) if len(w) >= 3]
        matched_kw = next((w for w in item_words if w in lower), None)
        if not matched_kw:
            continue
        # Match "<num> (kg|kilo|tin|box|pack|bag) <kw>" or "<kw> <num> (rupaye|rs|₹)"
        qty_match = re.search(rf"(\d+)\s*(?:kg|kilo|tin|tins|box|boxes|pack|packs|bag|bags)?\s*{re.escape(matched_kw)}", lower)
        price_match = re.search(rf"{re.escape(matched_kw)}[^0-9]{{0,15}}(\d+)\s*(?:rupaye|rs|inr|₹)", lower)
        if qty_match:
            new_qty = max(1, int(qty_match.group(1)))
            item["qty"] = new_qty
            item["total"] = round(new_qty * item["unit_price"], 2)
            changes.append(f"{item['name']} qty -> {new_qty}")
        if price_match:
            new_price = float(price_match.group(1))
            item["unit_price"] = new_price
            item["total"] = round(item["qty"] * new_price, 2)
            item["price_source"] = "voice_override"
            changes.append(f"{item['name']} rate -> ₹{new_price:,.0f}")
    return items, changes


def _create_reminder_ladder(merchant_id: str, festival: str, event_date_str: str) -> List[Dict[str, Any]]:
    try:
        ev_date = date.fromisoformat(event_date_str)
    except Exception:
        ev_date = date.today() + timedelta(days=21)

    ladder = [
        ("T-21d", (ev_date - timedelta(days=21)).isoformat(), f"{festival} planning: finalize stock list & check 60d QR budget."),
        ("T-7d", (ev_date - timedelta(days=7)).isoformat(), f"Order cutoff for {festival}: send confirmed list to wholesaler."),
        ("T-2d", (ev_date - timedelta(days=2)).isoformat(), f"Last-minute top-up check before {festival} rush."),
        ("T+3d", (ev_date + timedelta(days=3)).isoformat(), f"Post-{festival} check-in: review sales & first repayment."),
    ]
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    created: List[Dict[str, Any]] = []
    for stage, due, msg in ladder:
        rem_id = f"REM-{uuid.uuid4().hex[:8].upper()}"
        conn.execute(
            """
            INSERT INTO reminders (id, merchant_id, festival, stage, due_date, message, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?)
            """,
            (rem_id, merchant_id, festival, stage, due, msg, now_iso),
        )
        created.append({"id": rem_id, "stage": stage, "due_date": due, "message": msg, "status": "ACTIVE"})
    conn.commit()
    conn.close()
    log_audit("merchant", merchant_id, "REMINDER_LADDER_SET", "reminder", merchant_id, {"festival": festival, "count": len(created)})
    return created


def _polish_reply(language: str, fallback: str, allowed_numbers: Set[float]) -> str:
    """Optionally polish reply in Hinglish/Marathi while strictly enforcing numeric grounding."""
    lang_label = "Marathi" if language == "mr" else "Hinglish (natural conversational Hindi-English mix in Roman script)"
    system_prompt = (
        f"You are Paytm StockBridge Voice Copilot speaking to a kirana merchant in {lang_label}. "
        "Keep it warm, 2-3 short sentences, and use ONLY the exact numbers present in the draft. Never invent numbers."
    )
    llm_text, _ = _call_llm_text(system_prompt, f"Rewrite naturally:\n{fallback}", strong=False, max_tokens=180)
    if llm_text and verify_numbers_grounded(llm_text, allowed_numbers):
        return llm_text.strip()
    return fallback


def run_agent_turn(req: AgentTurnRequest) -> AgentTurnResponse:
    sid, sess = _get_or_create_session(req.merchant_id, req.session_id)
    tools_called: List[str] = []
    cards: Dict[str, Any] = {}
    suggested_replies: List[str] = []

    # 1. STT if audio_base64 provided
    transcript = (req.text or "").strip()
    stt_provider = "text_input"
    if req.audio_base64 and not transcript:
        spoken, stt_provider = transcribe_audio(req.audio_base64, mime_type=req.mime_type, language=req.language)
        transcript = spoken or ""
        if not transcript:
            transcript = "Kitna maal le sakta hoon?"
            stt_provider = "demo_fallback"

    # 2. Check / update DPDP consent
    if req.consent_granted is True:
        _record_dpdp_consent(req.merchant_id, True)
    consent_rec = latest_consent(req.merchant_id)
    consented = bool(consent_rec and consent_rec["granted"])

    lower = transcript.lower()
    grant_intent = any(k in lower for k in ["haan", "yes", "check karo", "consent", "allow", "ok", "thik hai", "theek hai"])
    if not consented and grant_intent and req.action != "start":
        _record_dpdp_consent(req.merchant_id, True)
        consented = True

    # Load merchant profile
    conn = get_connection()
    m_row = conn.execute("SELECT * FROM merchants WHERE id = ?", (req.merchant_id,)).fetchone()
    conn.close()
    if not m_row:
        raise ValueError("Merchant not found")
    merchant_name = m_row["name"].split()[0]
    own_funds = float(req.own_funds if req.own_funds is not None else m_row["cash_in_hand"])

    # Always know the upcoming festival trigger
    trigger = get_merchant_trigger(req.merchant_id)
    tools_called.append("get_trigger")
    sess["festival"] = trigger["festival_name"]
    cards["trigger"] = trigger

    if not sess["working_items"]:
        sess["working_items"] = _suggest_stock_list(req.merchant_id, trigger["festival_name"])

    # Apply any spoken qty/rate overrides
    sess["working_items"], voice_changes = _apply_voice_item_overrides(transcript, sess["working_items"])
    if voice_changes:
        tools_called.append("update_stock_list")

    # Determine intent / action
    action = req.action or ""
    if not action:
        if not transcript or any(k in lower for k in ["namaste", "start", "hello", "hi"]):
            action = "start"
        elif any(k in lower for k in ["slow", "kam sale", "kam bikri", "repayment", "kist"]):
            action = "slow_day_sim"
        elif any(k in lower for k in ["reminder", "yaad", "alert", "date"]) or (
            sess.get("pending_action") == "confirm_reminder" and grant_intent
        ):
            action = "confirm_reminder"
        elif any(k in lower for k in ["kfs", "loan", "credit", "apply", "udhar", "finance"]) or (
            sess.get("pending_action") == "confirm_financing" and grant_intent
        ):
            action = "confirm_financing"
        elif any(k in lower for k in ["list", "stock", "maal", "budget", "kitna", "order", "optimise", "price", "rate"]) or voice_changes:
            action = "plan_and_optimise"
        else:
            action = "plan_and_optimise"

    # Execute flow with strict guardrails
    if action == "start":
        sess["stage"] = "proactive_nudge"
        cards["stock_list"] = sess["working_items"]
        tools_called.append("suggest_stock_list")
        if consented:
            cf = analyze_cashflow(req.merchant_id)
            aff = compute_affordability(req.merchant_id)
            tools_called.extend(["get_cashflow", "compute_affordability"])
            cards["cashflow"] = cf.model_dump()
            cards["affordability"] = aff.model_dump()
            safe_budget = own_funds + aff.recommended_safe_loan
            reply_raw = (
                f"Namaste {merchant_name} ji! {trigger['festival_name']} {trigger['days_until']} din door hai. "
                f"Aapki pichle 60 din ki QR sales ₹{cf.avg_daily_inflow:,.0f}/day steady hai, aur ₹{own_funds:,.0f} apni poonji ke saath "
                f"aap ₹{safe_budget:,.0f} tak ka stock bina stress ke le sakte hain. Kya main Til, Gud aur Oil ki list banaun?"
            )
            allowed = {float(trigger["days_until"]), round(cf.avg_daily_inflow, 0), round(own_funds, 0), round(safe_budget, 0), 60.0}
        else:
            reply_raw = (
                f"Namaste {merchant_name} ji! {trigger['festival_name']} {trigger['days_until']} din door hai. "
                f"Main pichle bills aur wholesaler rate card se aapki stock list ready rakh sakti hoon. "
                f"Kya main aapke 60 din ke Paytm QR cashflow check karke safe budget bataun?"
            )
            allowed = {float(trigger["days_until"]), 60.0}
        suggested_replies = ["Haan, 60d budget check karo", "Kitna maal le sakta hoon?", "15 kilo til aur 20 kilo gud add karo"]

    elif action == "slow_day_sim":
        sess["stage"] = "slow_day_mode"
        normal_kist = 663.0
        slow_kist = 280.0
        reply_raw = (
            f"{merchant_name} ji, agar kisi din QR sales kam hoti hai, toh hamara sales-linked schedule "
            f"aapki daily kist ₹{normal_kist:,.0f} se ghatakar ₹{slow_kist:,.0f} kar deta hai—taaki cashflow par koi dabav na pade."
        )
        cards["slow_day"] = {"normal_daily_kist": normal_kist, "slow_day_kist": slow_kist, "trigger_reason": "Daily QR inflow 40% below 60d average"}
        allowed = {normal_kist, slow_kist}
        suggested_replies = ["Stock list dikhao", "Reminder set karo"]

    elif action == "confirm_reminder":
        sess["stage"] = "reminder_set"
        sess["pending_action"] = None
        reminders = _create_reminder_ladder(req.merchant_id, trigger["festival_name"], trigger["event_date"])
        tools_called.append("set_reminder")
        cards["reminders"] = reminders
        reply_raw = (
            f"Done {merchant_name} ji! Maine {trigger['festival_name']} ke liye {len(reminders)} reminders set kar diye hain: "
            f"planning, order cutoff, last-minute top-up aur festival ke baad check-in."
        )
        allowed = {float(len(reminders))}
        suggested_replies = ["Wholesaler ko list bhejo", "KFS terms dikhao"]

    elif action == "confirm_financing":
        if not consented:
            sess["stage"] = "consent_required"
            reply_raw = (
                f"{merchant_name} ji, financing check karne se pehle mujhe aapki 60 din ki QR history dekhne ki permission chahiye. "
                f"Kya main aapka 60-day cashflow check kar sakti hoon?"
            )
            allowed = {60.0}
            suggested_replies = ["Haan, 60d cashflow check karo"]
        else:
            aff = compute_affordability(req.merchant_id)
            opt = sess.get("last_optimisation")
            if not opt:
                items_models = [InvoiceItem(id=i["id"], name=i["name"], qty=i["qty"], unit_price=i["unit_price"], total=i["total"], priority=i["priority"], margin_pct=i["margin_pct"]) for i in sess["working_items"]]
                opt_res = optimize_order(items=items_models, own_funds=own_funds, safe_loan_limit=aff.recommended_safe_loan)
                opt = opt_res.model_dump()
                sess["last_optimisation"] = opt
            tools_called.append("prepare_application")
            if opt["optimised_loan"] <= 0:
                sess["stage"] = "no_loan_needed"
                reply_raw = (
                    f"Good news {merchant_name} ji! Aapka ₹{opt['optimised_total']:,.0f} ka order aapki ₹{own_funds:,.0f} apni poonji mein hi cover ho raha hai—kisi loan ki zaroorat nahi hai."
                )
                allowed = {round(opt["optimised_total"], 0), round(own_funds, 0)}
            else:
                sess["stage"] = "kfs_handover"
                cards["kfs_handover"] = {
                    "own_funds": own_funds,
                    "optimised_total": opt["optimised_total"],
                    "optimised_loan": opt["optimised_loan"],
                    "savings_amount": opt["savings_amount"],
                    "tenure_days": aff.recommended_tenure_days,
                    "note": "Agent never auto-approves credit. Final terms require merchant KFS acceptance & NBFC review.",
                }
                reply_raw = (
                    f"{merchant_name} ji, ₹{opt['optimised_total']:,.0f} ke order mein ₹{own_funds:,.0f} aapke apne hain aur baaki ₹{opt['optimised_loan']:,.0f} "
                    f"({aff.recommended_tenure_days} din) ke liye KFS draft ready hai. Aap screen par KFS verify karke confirm kar sakte hain."
                )
                allowed = {round(opt["optimised_total"], 0), round(own_funds, 0), round(opt["optimised_loan"], 0), float(aff.recommended_tenure_days)}
            cards["optimisation"] = opt
            cards["stock_list"] = sess["working_items"]
            suggested_replies = ["Reminder set karo", "Slow-day mode kaise kaam karta hai?"]

    else:
        # plan_and_optimise
        if not consented:
            sess["stage"] = "consent_required"
            cards["stock_list"] = sess["working_items"]
            tools_called.append("suggest_stock_list")
            est_total = sum(i["total"] for i in sess["working_items"])
            reply_raw = (
                f"{merchant_name} ji, wholesaler rate card se ₹{est_total:,.0f} ki estimated list ready hai. "
                f"Aapka safe budget batane ke liye mujhe 60 din ke QR data ki permission chahiye—kya main check karun?"
            )
            allowed = {round(est_total, 0), 60.0}
            suggested_replies = ["Haan, 60d cashflow check karo"]
        else:
            sess["stage"] = "optimised_plan"
            cf = analyze_cashflow(req.merchant_id)
            aff = compute_affordability(req.merchant_id)
            items_models = [
                InvoiceItem(
                    id=i["id"],
                    name=i["name"],
                    qty=i["qty"],
                    unit_price=i["unit_price"],
                    total=i["total"],
                    priority=i["priority"],
                    margin_pct=i["margin_pct"],
                )
                for i in sess["working_items"]
            ]
            opt_res = optimize_order(items=items_models, own_funds=own_funds, safe_loan_limit=aff.recommended_safe_loan)
            opt = opt_res.model_dump()
            sess["last_optimisation"] = opt
            tools_called.extend(["get_cashflow", "suggest_stock_list", "optimise_order"])

            cards["cashflow"] = cf.model_dump()
            cards["affordability"] = aff.model_dump()
            cards["stock_list"] = sess["working_items"]
            cards["optimisation"] = opt

            change_note = f"Maine {', '.join(voice_changes)} update kar diya hai. " if voice_changes else ""
            if opt["optimised_loan"] > 0:
                sess["pending_action"] = "confirm_reminder"
                reply_raw = (
                    f"{change_note}Aapke ₹{own_funds:,.0f} apne funds aur ₹{aff.recommended_safe_loan:,.0f} safe limit se "
                    f"₹{opt['optimised_total']:,.0f} ka plan bana hai (₹{opt['savings_amount']:,.0f} extra udhar bachaya). "
                    f"Kya main order aur cutoff ka reminder set kar doon?"
                )
                allowed = {
                    round(own_funds, 0),
                    round(aff.recommended_safe_loan, 0),
                    round(opt["optimised_total"], 0),
                    round(opt["savings_amount"], 0),
                }
                suggested_replies = ["Haan, reminder set karo", "KFS financing draft dikhao", "Slow-day mode batao"]
            else:
                sess["pending_action"] = "confirm_reminder"
                reply_raw = (
                    f"{change_note}₹{opt['optimised_total']:,.0f} ka poora order aapki ₹{own_funds:,.0f} apni poonji mein hi fit ho raha hai—koi loan nahi chahiye. "
                    f"Kya main order reminder set kar doon?"
                )
                allowed = {round(opt["optimised_total"], 0), round(own_funds, 0)}
                suggested_replies = ["Haan, reminder set karo", "Wholesaler ko list bhejo"]

    final_reply = _polish_reply(req.language, reply_raw, allowed)
    audio_b64, tts_provider = synthesize_speech(final_reply, language=req.language)

    return AgentTurnResponse(
        session_id=sid,
        merchant_id=req.merchant_id,
        transcript=transcript,
        stt_provider=stt_provider,
        reply_text=final_reply,
        reply_audio_b64=audio_b64,
        tts_provider=tts_provider,
        stage=sess["stage"],
        consent_granted=consented,
        tools_called=tools_called,
        cards=cards,
        suggested_replies=suggested_replies,
    )
