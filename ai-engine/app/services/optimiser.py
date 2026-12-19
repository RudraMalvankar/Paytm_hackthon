from typing import List
from ..models import InvoiceItem, OptimisedItem, OptimizeOrderResponse

PRIORITY_RANK = {
    "essential": 4,
    "high_margin": 3,
    "festival": 2,
    "optional": 1,
}


def optimize_order(
    items: List[InvoiceItem],
    own_funds: float,
    safe_loan_limit: float,
) -> OptimizeOrderResponse:
    """Constrained order optimiser: rebuilds order within (own_funds + safe_loan_limit) by priority & margin."""
    if len({item.id for item in items}) != len(items):
        raise ValueError("Duplicate invoice line IDs")
    for item in items:
        if abs(item.total - round(item.qty * item.unit_price, 2)) > 0.001:
            raise ValueError("Invoice line total does not match quantity and unit price")
    original_total = round(sum(item.total for item in items), 2)
    requested_loan = round(max(0.0, original_total - own_funds), 2)
    max_budget = round(own_funds + safe_loan_limit, 2)

    if original_total <= max_budget:
        optimised_items = [
            OptimisedItem(
                id=item.id,
                name=item.name,
                original_qty=item.qty,
                optimised_qty=item.qty,
                unit_price=item.unit_price,
                original_total=item.total,
                optimised_total=item.total,
                priority=item.priority,
                margin_pct=item.margin_pct,
                action="kept",
            )
            for item in items
        ]
        return OptimizeOrderResponse(
            original_total=original_total,
            own_funds=own_funds,
            requested_loan=requested_loan,
            safe_loan_limit=safe_loan_limit,
            optimised_total=original_total,
            optimised_loan=requested_loan,
            savings_amount=0.0,
            borrowing_reduction_pct=0.0,
            optimised_items=optimised_items,
            explanations=[
                f"Your requested loan of ₹{requested_loan:,.0f} is within your safe borrowing limit of ₹{safe_loan_limit:,.0f}.",
                "All items in your supplier order can be funded safely without trimming quantities.",
            ],
            needs_optimisation=False,
        )

    # Sort items by priority rank desc, then margin_pct desc
    sorted_items = sorted(
        items,
        key=lambda x: (PRIORITY_RANK.get(x.priority, 1), x.margin_pct),
        reverse=True,
    )

    remaining_budget = max_budget
    result_map: dict[str, OptimisedItem] = {}
    reduced_names: List[str] = []
    deferred_names: List[str] = []
    kept_names: List[str] = []

    for item in sorted_items:
        if item.unit_price <= 0:
            qty_fit = item.qty
        else:
            qty_fit = min(item.qty, int(remaining_budget // item.unit_price))

        opt_total = round(qty_fit * item.unit_price, 2)
        remaining_budget = round(remaining_budget - opt_total, 2)

        if qty_fit == item.qty:
            action = "kept"
            kept_names.append(item.name)
        elif qty_fit > 0:
            action = "reduced"
            reduced_names.append(f"{item.name} ({item.qty} → {qty_fit} units)")
        else:
            action = "deferred"
            deferred_names.append(item.name)

        result_map[item.id] = OptimisedItem(
            id=item.id,
            name=item.name,
            original_qty=item.qty,
            optimised_qty=qty_fit,
            unit_price=item.unit_price,
            original_total=item.total,
            optimised_total=opt_total,
            priority=item.priority,
            margin_pct=item.margin_pct,
            action=action,
        )

    # Preserve original item order for UI display
    optimised_items = [result_map[item.id] for item in items]
    optimised_total = round(sum(i.optimised_total for i in optimised_items), 2)
    optimised_loan = round(max(0.0, optimised_total - own_funds), 2)
    savings_amount = round(max(0.0, requested_loan - optimised_loan), 2)
    reduction_pct = round((savings_amount / requested_loan * 100.0), 1) if requested_loan > 0 else 0.0

    explanations = [
        f"Requested loan ₹{requested_loan:,.0f} exceeded your safe cash-flow limit of ₹{safe_loan_limit:,.0f}.",
        f"StockBridge AI rebuilt your order to ₹{optimised_total:,.0f} (₹{own_funds:,.0f} own funds + ₹{optimised_loan:,.0f} loan), saving ₹{savings_amount:,.0f} ({reduction_pct}% less borrowing).",
    ]
    if any(i.priority == "essential" and i.optimised_qty < i.original_qty for i in optimised_items):
        explanations.append("Available funds cannot cover all requested essential stock. Review the shortfall before proceeding.")
    if kept_names:
        explanations.append(f"Kept the full requested quantities for: {', '.join(kept_names)}.")
    if reduced_names:
        explanations.append(f"Reduced these quantities to fit the budget: {', '.join(reduced_names)}.")
    if deferred_names:
        explanations.append(f"Deferred to next restock cycle: {', '.join(deferred_names)}.")

    return OptimizeOrderResponse(
        original_total=original_total,
        own_funds=own_funds,
        requested_loan=requested_loan,
        safe_loan_limit=safe_loan_limit,
        optimised_total=optimised_total,
        optimised_loan=optimised_loan,
        savings_amount=savings_amount,
        borrowing_reduction_pct=reduction_pct,
        optimised_items=optimised_items,
        explanations=explanations,
        needs_optimisation=True,
    )
