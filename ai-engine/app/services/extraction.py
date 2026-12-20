import re
import uuid
from typing import List, Tuple
from ..models import InvoiceItem
from .llm_client import extract_items_with_llm


PRESET_INVOICES = {
    "ramesh_festival": {
        "invoice_number": "INV-SG-2026-3501",
        "supplier_id": "SUP-001",
        "supplier_name": "Shree Ganesh Agro Distributors",
        "items": [
            InvoiceItem(id="item-1", name="Toor Dal & Basmati Rice (Staples)", qty=10, unit_price=1200, total=12000, priority="essential", margin_pct=14),
            InvoiceItem(id="item-2", name="Fortune Sunflower Oil (15L Tins)", qty=5, unit_price=2000, total=10000, priority="essential", margin_pct=12),
            InvoiceItem(id="item-3", name="Biscuits, Namkeen & Tea Packs", qty=12, unit_price=500, total=6000, priority="high_margin", margin_pct=20),
            InvoiceItem(id="item-4", name="Festival Gift Hampers & Dry Fruits", qty=7, unit_price=1000, total=7000, priority="festival", margin_pct=24),
        ],
    },
    "kirana_weekly": {
        "invoice_number": "INV-MC-2026-1142",
        "supplier_id": "SUP-002",
        "supplier_name": "Metro Cash & Carry Wholesale",
        "items": [
            InvoiceItem(id="item-1", name="Atta & Wheat Flour (50kg)", qty=8, unit_price=1600, total=12800, priority="essential", margin_pct=13),
            InvoiceItem(id="item-2", name="Detergent & Soaps Bulk Box", qty=6, unit_price=1100, total=6600, priority="high_margin", margin_pct=18),
            InvoiceItem(id="item-3", name="Cold Drinks & Juices Crate", qty=10, unit_price=750, total=7500, priority="optional", margin_pct=22),
        ],
    },
}

VOICE_KEYWORDS_PRIORITY = {
    "chawal": "essential",
    "tandul": "essential",
    "rice": "essential",
    "dal": "essential",
    "atta": "essential",
    "oil": "essential",
    "tel": "essential",
    "sugar": "essential",
    "namkeen": "high_margin",
    "biscuit": "high_margin",
    "tea": "high_margin",
    "chai": "high_margin",
    "chaha": "high_margin",
    "dry fruit": "festival",
    "diwali": "festival",
    "festival": "festival",
    "gift": "festival",
    "sweet": "festival",
    "cold drink": "optional",
    "juice": "optional",
}


def _infer_priority(name: str) -> Tuple[str, float]:
    lower = name.lower()
    for kw, prio in VOICE_KEYWORDS_PRIORITY.items():
        if kw in lower:
            margin = {"essential": 14.0, "high_margin": 20.0, "festival": 24.0, "optional": 16.0}[prio]
            return prio, margin
    return "high_margin", 16.0


def extract_invoice_items(mode: str, raw_text: str | None, preset_id: str | None, supplier_id: str, language: str = "hi") -> Tuple[str, List[InvoiceItem], float, str]:
    """Extract structured invoice line items via LLM (with regex fallback) or preset."""
    if mode == "preset" or (not raw_text and preset_id):
        if preset_id not in PRESET_INVOICES:
            raise ValueError("Unknown invoice preset")
        key = preset_id
        preset = PRESET_INVOICES[key]
        return preset["invoice_number"], preset["items"], 0.98, "preset"

    text = (raw_text or "").strip()
    non_empty_lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    is_pipe_table = mode == "invoice" and bool(non_empty_lines) and all(ln.count("|") >= 2 for ln in non_empty_lines)
    if text and not is_pipe_table:
        llm_items, provider = extract_items_with_llm(mode=mode, raw_text=text, language=language)
        if llm_items:
            prefix = "VOICE" if mode == "voice" else "INV"
            return f"{prefix}-{uuid.uuid4().hex[:6].upper()}", llm_items, 0.95, provider

    items: List[InvoiceItem] = []

    if mode == "voice":
        # Parse clauses separated by comma, 'aur', 'ani', 'and', or newline
        clauses = [c.strip() for c in re.split(r"[,;\n]+|\baur\b|\bani\b|\band\b", text, flags=re.IGNORECASE) if c.strip()]
        for idx, clause in enumerate(clauses, start=1):
            nums = [int(n) for n in re.findall(r"\d+", clause)]
            if len(nums) >= 2:
                qty = max(1, nums[0])
                unit_price = float(nums[1])
                total = round(qty * unit_price, 2)
            elif len(nums) == 1:
                qty = 1
                unit_price = float(nums[0])
                total = unit_price
            else:
                continue
            # Clean item name by removing numbers and currency/unit words
            clean_name = re.sub(r"\b(\d+|rupaye|rs|inr|ka|ke|ki|bori|tin|dabbe|pack|packs|chahiye)\b", "", clause, flags=re.IGNORECASE)
            clean_name = re.sub(r"\s+", " ", clean_name).strip(" -:") or f"Stock Item {idx}"
            prio, margin = _infer_priority(clean_name)
            items.append(
                InvoiceItem(
                    id=f"voice-{idx}",
                    name=clean_name.title(),
                    qty=qty,
                    unit_price=unit_price,
                    total=total,
                    priority=prio,
                    margin_pct=margin,
                )
            )
        if items:
            return f"VOICE-{uuid.uuid4().hex[:6].upper()}", items, 0.91, "regex_fallback"

    # OCR / structured invoice text parsing: lines like "Item | 10 | 1200" or "Rice x 10 @ 1200" or "Rice - 12000"
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    for idx, line in enumerate(lines, start=1):
        if "|" in line:
            parts = [p.strip() for p in line.split("|") if p.strip()]
            name_part = parts[0]
            num_source = " ".join(parts[1:]) if len(parts) > 1 else line
            nums = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", num_source)]
        else:
            split_parts = re.split(r"[x@\-–]", line, maxsplit=1)
            name_part = split_parts[0].strip()
            num_source = split_parts[1] if len(split_parts) > 1 else line
            nums = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", num_source)]
            if not nums:
                nums = [float(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", line)]

        if not nums:
            continue
        if len(nums) >= 2:
            qty = max(1, min(10000, int(nums[0])))
            unit_price = max(0.0, min(500000.0, nums[1]))
            total = round(qty * unit_price, 2)
        else:
            qty = 1
            unit_price = max(0.0, min(500000.0, nums[0]))
            total = unit_price
        name_part = name_part or f"Invoice Item {idx}"
        prio, margin = _infer_priority(name_part)
        items.append(
            InvoiceItem(
                id=f"ocr-{idx}",
                name=name_part.title(),
                qty=qty,
                unit_price=unit_price,
                total=total,
                priority=prio,
                margin_pct=margin,
            )
        )

    if not items:
        raise ValueError("No readable invoice items. Enter quantities and prices manually.")

    return f"INV-{uuid.uuid4().hex[:6].upper()}", items, 0.94, "regex_fallback"
