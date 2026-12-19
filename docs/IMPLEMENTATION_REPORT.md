# StockBridge implementation report

## Phase 0 — Baseline

Created `codex/stockbridge-hardening` and retained the original checkout history. Installed dependencies and used Python 3.13 with isolated SQLite databases. The initial checks lacked dependencies, so there is no successful pre-edit test run. The example environment defaults to `AI_DEMO_MODE=true`.

## Phase 1 — Affordability and data quality

`cashflow.py`, `kfs.py` and `policy.py` now use a versioned demo policy. The calculation removes the forced INR 3,000 minimum, rounds principal down, excludes incomplete calendar days and returns no credit for insufficient history or unverified KYC. The minimum coverage assumption is 45 observed days in 60. The CSV route validates dates, finite amounts and duplicate days before replacing history.

The 32% retention, haircut range, 80% cap and pricing are illustrative assumptions. The existing tenure selector still uses a fixed INR 15,000 target. Purchase-specific tenure selection, detailed transaction provenance and separate cash reserves remain unfinished.

## Phase 2 — Consent and access

`consent.py` checks the latest scoped decision before cash-flow analysis. Withdrawal blocks new assessments. Merchant detail hides QR rows without consent. The gateway binds merchant paths and bodies to the signed identity. FastAPI requires an internal token and actor headers. Demo login uses fixed identities and is disabled in Node production mode. Production gateway startup requires configured secrets.

`order_snapshots` stores an expiring server-generated order assessment, policy version, consent reference and a hash of financial inputs. Application creation checks the snapshot, canonical line totals, supplier verification and duplicate invoices. A transaction serializes application creation and blocks another active application for the merchant. This is a conservative demo reservation rule.

The default internal token is for local demonstrations. The deployment needs private networking, secret management and real identity integration. Lender scope and access to nonfinancial merchant profile fields need further review. PostgreSQL behavior has not been verified.

## Phase 3 — Lender and settlement

`db_routes.py` validates decision names, tenure and amounts. Approval produces illustrative terms awaiting merchant acceptance. Acceptance checks the current financial inputs and supplier, then creates a simulated payout. Changing the financing amount requires a revised order. Decision retries compare the original request. Repayment events support partial payments and reject conflicting event IDs and overpayments.

`MerchantTerms.jsx` shows the final costs and requests acceptance. The KFS uses a financed fee included once in repayments, with gross principal at time zero for IRR. README describes this convention. There is no real settlement or regulatory certification. Payment events and acceptance are local simulations. Full concurrency testing and a configurable payout hold remain outstanding.

## Phase 4 — Restock reminders

`triggers.py` now provides a date-aware weekly planning reminder with an expiry date. It makes no personalized credit or demand forecast before consent. The UI displays the reminder and asks the merchant to review stock needs. Curated festival dates, procurement-cycle evidence and observed sales trends remain to be implemented.

## Phase 5 — Order optimisation

`optimiser.py` rejects duplicate IDs and inconsistent line totals. It reports when essential quantities cannot all fit the budget and avoids claiming every retained item is essential. The existing deterministic priority allocation remains in place. Global optimisation and explicit merchant confirmation of essential shortfalls remain open.

## Phase 6 — Extraction and explanations

`extraction.py` rejects unreadable text and unknown presets instead of returning an unrelated sample invoice. The existing provider and numeric grounding mechanisms remain. More work is needed on manual entry, MIME signature validation, uncertainty display and provider failure coverage.

## Phase 7 — Evaluation

`backtest.py` uses the same aggregate 60-day shortfall definition for both policies and reports approved, declined and shortfall counts. The simulation labels its assumptions and timing limitation. Gateway metrics identify local demo activity. The lender screen uses computed cash-flow values. Sensitivity runs and comparable essential-fulfilment metrics remain open.

## Phase 8 — Verification

- Backend: 42 tests passed using Python 3.13 and isolated SQLite databases.
- Gateway: 2 tests passed, including path and body ownership checks.
- Frontend: Vite production build passed.
- Three framework deprecation warnings remain.
- Backend tests cover consent withdrawal, internal authentication, malformed CSV preservation, stale snapshots, invalid decisions, partial payment retries and the simulated acceptance flow.
- Browser end-to-end and PostgreSQL testing remain outstanding.

## Demo calculations

The seeded Ramesh assessment before and after the first safeguards remains INR 3,266.44 average daily inflow, INR 16,849.20 monthly surplus and INR 19,000 recommended principal over 45 days. Zero surplus previously produced INR 3,000 and now produces zero. The separate INR 18,000 controlled fixture yields an INR 28,000 order and 28% less borrowing. These figures are synthetic examples.

## Changed areas

The changes span backend services, API routes and models, both database schemas, gateway authentication and proxy routes, frontend consent, reminder, order and terms screens, tests, environment example and README. Run the schema initializer when starting the updated application to create the new tables. No existing data migration was exercised against PostgreSQL.

The plan is partially implemented. The outstanding items above should be completed before declaring the hackathon release checklist satisfied. Real lending requires independent policy, privacy, security and regulatory review.
