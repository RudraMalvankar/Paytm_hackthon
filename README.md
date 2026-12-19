# Paytm StockBridge AI

**Finance the need, not unnecessary debt.**

Paytm StockBridge AI is an inventory-first working-capital assistant for Indian Kirana and MSME merchants. Instead of letting merchants over-borrow against an entire wholesale invoice, StockBridge AI extracts line items, checks consented 60-day Paytm UPI QR cash flows, trims or defers non-essential stock to fit a **surplus-safe borrowing limit**, and routes the optimised plan to a regulated NBFC/Bank partner for Key Fact Statement (KFS) issuance and direct supplier settlement.

---

## The Problem, User & Right Moment

- **The User**: Small Kirana and retail merchants (e.g., Ramesh Kirana, Pune) who buy ₹25,000–₹50,000 of wholesale stock on credit before demand spikes, often borrowing more than their daily cash flow can safely repay.
- **The Problem**: Traditional working-capital loans fund the full invoice blindly, leading to high EMIs, cash-flow stress, or outright rejection.
- **The Right Moment**: **Seasonal & Festival Restock Triggers** (e.g., *"Diwali in 3 weeks — historical kirana demand +38%. Here is a safe ₹18,000 restock plan"*), nudging merchants *before* they over-leverage.

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite Frontend<br/>(:5173)"] -->|JWT Bearer| GW["Node/Express Gateway<br/>Auth, CORS, Rate Limit (:4000)"]
    GW -->|Timeout + Retry| AI["FastAPI AI & Credit Engine<br/>(:8000)"]
    AI --> DB[("SQLite DB<br/>Append-Only Audit + Idempotency")]
    AI -->|Extraction & Grounded Hindi/Marathi<br/>Cached Demo Mode + Regex Fallback| LLM["Anthropic Claude API"]
```

> **Core Boundary**: The LLM only extracts unstructured orders and explains decisions in Hindi/Marathi. All credit limits, order optimisation, surplus caps, and APR calculations are **100% deterministic**.

---

## APR & Surplus-Capped Repayment Methodology

1. **Surplus-Capped Safe Borrowing**:
   - Net monthly surplus = `conservative_monthly_retention - (rent + utilities + existing_emi)`.
   - Total repayable over the loan tenure is capped at **≤ 80% of net surplus over that tenure**, deriving the safe loan ceiling, tenure (`30`, `45`, or `60` days), and projected daily QR deduction percentage from one consistent ceiling.
2. **Projected Sales-Linked Repayment Schedule**:
   - Generates the full daily schedule (`30`/`45`/`60` rows) based on projected daily QR inflow, with the final day settling any remainder. If actual daily sales fall short, the unpaid balance carries over or extends tenure.
3. **IRR-Based APR (`RBI/2024-25/18` KFS Convention)**:
   - Solves for daily internal rate of return $r_{\text{daily}}$ where:
     $$\text{Sanctioned Amount} = \sum_{t=1}^{n} \frac{\text{Repayment}_t}{(1 + r_{\text{daily}})^t}$$
   - Reports both **Effective Annualized APR**: $((1 + r_{\text{daily}})^{365} - 1) \times 100$ and **Nominal Annualized APR**: $r_{\text{daily}} \times 365 \times 100$.
4. **Cooling-Off & Escrow**:
   - Cooling-off / look-up period applies per the Regulated Entity's Board policy (borrower may exit by paying principal + proportionate APR + disclosed upfront fee, with zero prepayment penalty). Simulated supplier payouts are held in UPI escrow until the look-up window closes.

---

## How to Run Locally

### 1. Environment Setup
Copy `.env.example` to `.env` (optional: add `ANTHROPIC_API_KEY`; leave `AI_DEMO_MODE=true` for zero-cost cached demo responses).

### 2. Start Services
**AI Engine (FastAPI, port 8000):**
```powershell
cd ai-engine
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
```

**API Gateway (Node/Express, port 4000):**
```powershell
cd gateway
npm install
npm start
```

**Frontend (React + Vite, port 5173):**
```powershell
cd frontend
npm install
npm run dev
```

### 3. Run Tests
```powershell
cd ai-engine; .\.venv\Scripts\python.exe -m pytest -v
cd gateway; npm test
cd frontend; npm run build
```

---

## Screenshots

| Step 1: Invoice / Voice & Festival Trigger | Step 2: Consent & 60d QR Cash-Flow |
|---|---|
| ![Step 1](video/assets/ui-step1.png) | ![Step 2](video/assets/ui-step2.png) |

| Step 3: Constrained Order Optimiser | Lender Review & KFS Dashboard |
|---|---|
| ![Step 3](video/assets/ui-step3.png) | ![Lender](video/assets/ui-lender.png) |

---

## Honest Limitations

- **Simulated Paytm Infrastructure**: QR transaction histories, supplier registry verification, UPI escrow payouts, and UTR references are simulated locally in SQLite rather than connected to live Paytm production APIs.
- **Projected Repayments**: The daily sales-linked repayment schedule is a forward projection from historical average daily QR inflows; live settlement webhooks are simulated via `/simulate-pay`.
- **Synthetic Backtest**: The 200-merchant backtest in the Impact tab is a **fixed-seed synthetic simulation** (not live pilot evidence) designed to stress-test the surplus cap against cash-flow shocks.
- **Roadmap**: PostgreSQL + Alembic migrations, live Account Aggregator (AA) integration, and full automated data-deletion workflows are out of scope for this hackathon build.

---

## License
[MIT](LICENSE)

The illustrative fee is financed and included exactly once in repayments. Gross principal is the time-zero proceeds used for IRR. Final terms require merchant acceptance before simulated payout. See docs/IMPLEMENTATION_REPORT.md for implementation status.
