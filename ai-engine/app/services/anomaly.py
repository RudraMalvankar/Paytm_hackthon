from typing import List
from db.database import get_connection
from ..models import AnomalyFlag, InvoiceItem


def detect_anomalies(
    merchant_id: str,
    invoice_number: str,
    supplier_id: str,
    items: List[InvoiceItem],
    total_amount: float,
) -> List[AnomalyFlag]:
    """Flag duplicate invoices, unverified suppliers, or unusual price/order spikes."""
    flags: List[AnomalyFlag] = []
    conn = get_connection()

    # 1. Duplicate invoice check
    dup = conn.execute(
        "SELECT id FROM credit_applications WHERE merchant_id = ? AND invoice_number = ?",
        (merchant_id, invoice_number),
    ).fetchone()
    if dup:
        flags.append(
            AnomalyFlag(
                code="DUPLICATE_INVOICE",
                severity="high",
                message=f"Invoice {invoice_number} was already submitted in application {dup['id']}.",
            )
        )

    # 2. Supplier verification check
    sup = conn.execute("SELECT verified, name FROM suppliers WHERE id = ?", (supplier_id,)).fetchone()
    if not sup:
        flags.append(
            AnomalyFlag(
                code="UNKNOWN_SUPPLIER",
                severity="high",
                message=f"Supplier {supplier_id} is not in the Paytm Verified Supplier Registry.",
            )
        )
    elif sup["verified"] == 0:
        flags.append(
            AnomalyFlag(
                code="UNVERIFIED_SUPPLIER",
                severity="medium",
                message=f"Supplier {sup['name']} is pending GST/UPI verification.",
            )
        )

    # 3. Single-item concentration or odd-amount check
    if total_amount > 0:
        for item in items:
            if item.total / total_amount > 0.75 and len(items) > 1:
                flags.append(
                    AnomalyFlag(
                        code="CONCENTRATED_SKU",
                        severity="low",
                        message=f"{item.name} accounts for {round(item.total / total_amount * 100)}% of the invoice.",
                    )
                )
            if item.unit_price > 25000:
                flags.append(
                    AnomalyFlag(
                        code="HIGH_UNIT_PRICE",
                        severity="medium",
                        message=f"Unusually high unit price (₹{item.unit_price:,.0f}) detected for {item.name}.",
                    )
                )

    # 4. Round-tripping & invoice-spike checks
    prior_with_sup = conn.execute(
        "SELECT COUNT(*) AS cnt FROM credit_applications WHERE merchant_id = ? AND supplier_id = ?",
        (merchant_id, supplier_id),
    ).fetchone()
    if prior_with_sup and int(prior_with_sup["cnt"]) == 0 and total_amount > 25000:
        flags.append(
            AnomalyFlag(
                code="NEW_SUPPLIER_LARGE_FIRST_ORDER",
                severity="medium",
                message=f"First-time order with {supplier_id} exceeds ₹25,000 (₹{total_amount:,.0f}); verify delivery to prevent round-tripping.",
            )
        )

    qr_avg_row = conn.execute(
        "SELECT AVG(inflow_amount) AS avg_inflow FROM qr_transactions WHERE merchant_id = ?",
        (merchant_id,),
    ).fetchone()
    if qr_avg_row and qr_avg_row["avg_inflow"] is not None:
        avg_daily = float(qr_avg_row["avg_inflow"])
        if avg_daily > 0 and total_amount > avg_daily * 15.0:
            flags.append(
                AnomalyFlag(
                    code="INVOICE_SPIKE_VS_TURNOVER",
                    severity="medium",
                    message=f"Invoice (₹{total_amount:,.0f}) is >15× avg daily QR inflow (₹{avg_daily:,.0f}); review for round-tripping risk.",
                )
            )

    conn.close()
    return flags
