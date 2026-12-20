# Paytm StockBridge AI — API Reference

## API Gateway (`http://localhost:4000`)

All protected endpoints use **HS256 JWT Bearer authentication** (`POST /api/auth/login` for demo sessions when `ALLOW_DEMO_LOGIN=true`). Gateway-to-Engine calls are authenticated via `X-Internal-Token`.

### Workflow Endpoints
- `GET /api/workflow/triggers/:merchantId` — Date-aware upcoming festival restock trigger (generic calendar reminder before consent; consented 7d vs 28d trend after consent).
- `POST /api/workflow/extract` — Extract items, quantities, prices, and anomalies from invoice text, preset, or regional voice note.
- `POST /api/workflow/extract-image` — Live OpenAI Vision (`gpt-4o-mini`) invoice photo extraction.
- `POST /api/workflow/extract-audio` — Live OpenAI Whisper (`whisper-1`) voice audio transcription + extraction.
- `POST /api/workflow/consent` / `POST /api/workflow/consent/withdraw` — Record or withdraw explicit DPDP merchant consent for Paytm UPI QR cash-flow analysis.
- `POST /api/workflow/merchants/:id/qr-upload` — Upload real Paytm/bank transaction CSV (`date,inflow_amount[,tx_count]`).
- `GET /api/workflow/affordability/:merchantId` — Run 60-day cash-flow forecast and surplus-capped affordability engine.
- `POST /api/workflow/optimize` — Run constrained Safe Order Optimiser within `(own_funds + server_safe_loan_limit)` and issue a server snapshot.
- `POST /api/workflow/explain` — Generate grounded Hindi or Marathi merchant explanation (with Devanagari numeric guard).
- `POST /api/workflow/speak` — Generate OpenAI `tts-1` Soundbox MP3 audio for the offer explanation.
- `POST /api/workflow/confirm` — Merchant confirms optimised order snapshot and submits application to Bank/NBFC.

### Lender, Payout, Repayment & Impact Endpoints
- `GET /api/merchants` / `GET /api/merchants/:id` — Simulated Paytm merchant profile & consented QR history.
- `GET /api/suppliers` — Simulated Paytm Verified Supplier Registry.
- `GET /api/lender/applications` — List credit applications for Bank/NBFC review.
- `POST /api/lender/applications/:id/decide` — Idempotent lender decision (`APPROVE` | `ADJUST` | `REJECT`), generating illustrative KFS and repayment schedule.
- `POST /api/lender/applications/:id/accept` — Explicit merchant acceptance of final lender terms before simulated payout release.
- `GET /api/payouts` — List simulated direct supplier payouts.
- `GET /api/repayments?application_id=...` — List daily projected sales-linked QR repayments.
- `POST /api/repayments/:id/simulate-pay` — Simulate daily Paytm QR settlement (supports partial payment & shortfall tracking).
- `GET /api/backtest` — Multi-shock (`10%–40%`) synthetic policy stress test (not live pilot evidence).
- `GET /api/pilot/metrics` — Pre-pilot targets and local session counters.
- `GET /api/audit-logs` — Append-only compliance and consent audit trail (PII masked at write time).
