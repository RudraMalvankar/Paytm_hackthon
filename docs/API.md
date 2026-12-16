# Paytm StockBridge AI — API Reference

## API Gateway (`http://localhost:4000`)

All gateway endpoints accept `x-role` (`merchant` | `lender` | `admin`) and `x-actor-id`.

### Workflow Endpoints
- `POST /api/workflow/extract` — Extract items, quantities, prices, and anomalies from invoice text, preset, or regional voice note.
- `POST /api/workflow/consent` — Record explicit merchant consent for Paytm UPI QR cash-flow analysis.
- `GET /api/workflow/affordability/:merchantId` — Run 60-day cash-flow forecast and affordability rules engine.
- `POST /api/workflow/optimize` — Run constrained Safe Order Optimiser within `(own_funds + safe_loan_limit)`.
- `POST /api/workflow/confirm` — Merchant confirms optimised order and submits application to Bank/NBFC.

### Lender, Payout, Repayment & Pilot Endpoints
- `GET /api/merchants` / `GET /api/merchants/:id` — Simulated Paytm merchant profile & QR history.
- `GET /api/suppliers` — Simulated Paytm Verified Supplier Registry.
- `GET /api/lender/applications` — List credit applications for Bank/NBFC review.
- `POST /api/lender/applications/:id/decide` — Lender (`lender` or `admin` role) approves, adjusts, or rejects; generates KFS, supplier payout UTR, and daily QR repayment schedule.
- `GET /api/payouts` — List direct supplier payouts.
- `GET /api/repayments?application_id=...` — List daily cash-flow-aligned QR repayments.
- `POST /api/repayments/:id/simulate-pay` — Simulate daily Paytm QR auto-deduction settlement.
- `GET /api/pilot/metrics` — 60-day / 200-merchant pilot telemetry vs targets.
- `GET /api/audit-logs` — Immutable compliance and consent audit trail.
