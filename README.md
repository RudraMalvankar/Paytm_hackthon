# Paytm StockBridge AI

**Finance the need, not unnecessary debt.**

Paytm StockBridge AI is an inventory-first working-capital assistant for Indian Kirana and MSME merchants (Paytm Build for India AI Hackathon — **PS-3: Credit, Grow the Book and the Segments**). Instead of letting merchants over-borrow against an entire wholesale invoice, StockBridge AI extracts line items from invoices or regional voice notes, checks consented 60-day Paytm UPI QR cash flows, trims or defers non-essential stock to fit a **surplus-safe borrowing limit**, and routes the optimised plan to a simulated regulated lender for Key Facts Statement (KFS) issuance, merchant terms acceptance, and direct supplier settlement.

---

## The Problem, User & Right Moment

- **The User**: Small Kirana and retail merchants (e.g., Ramesh Kirana, Pune) who buy ₹25,000–₹50,000 of wholesale stock before seasonal demand spikes, often borrowing more than their daily cash flow can safely repay.
- **The Problem**: Traditional working-capital loans fund the full invoice blindly, leading to high EMIs, cash-flow stress, or outright rejection.
- **The Right Moment**: **Date-Aware Festival & Seasonal Restock Triggers** (e.g., *Makar Sankranti*, *Holi*, *Gudi Padwa*) paired with the wholesale order moment—nudging merchants before they over-leverage, while strictly gating personalised cash-flow insights behind explicit DPDP consent.

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite Frontend<br/>(:5173)"] -->|JWT Bearer| GW["Node/Express Gateway<br/>Auth, CORS, Rate Limit (:4000)"]
    GW -->|X-Internal-Token + Retries| AI["FastAPI AI & Credit Engine<br/>(:8000)"]
    AI --> DB[("SQLite / Neon PostgreSQL<br/>Append-Only Audit + Snapshots")]
    AI -->|Vision OCR, Whisper STT, Text Extraction<br/>TTS Soundbox + Grounded Hindi/Marathi| LLM["OpenAI / Anthropic APIs<br/>(Demo Mode + Regex Fallback)"]
```

> **Core Boundary**: The LLM only extracts unstructured orders and generates localized explanations. All credit limits, order optimisation, surplus caps, and APR calculations are **100% deterministic**.

---

## APR & Surplus-Capped Repayment Methodology

1. **Surplus-Capped Safe Borrowing**:
   - Net monthly surplus = `conservative_monthly_retention - (rent + utilities + existing_emi + active_stockbridge_obligations)`.
   - Total repayable over the loan tenure is capped at **≤ 80% of net surplus over that tenure**, deriving the safe loan ceiling, tenure (`30`, `45`, or `60` days), and projected daily QR deduction percentage from one consistent ceiling. Zero/non-positive surplus or insufficient QR history (< 45 days) returns `₹0` eligible credit.
2. **Projected Sales-Linked Repayment Schedule**:
   - Generates the full daily schedule (`30`/`45`/`60` rows) based on projected daily QR inflow. Partial payments and shortfalls are tracked as remaining balance for review.
3. **IRR-Based APR (Illustrative KFS Convention)**:
   - Solves for daily internal rate of return $r_{\text{daily}}$ on gross principal with a financed fee:
     $$\text{Sanctioned Amount} = \sum_{t=1}^{n} \frac{\text{Repayment}_t}{(1 + r_{\text{daily}})^t}$$
   - Reports both **Effective Annualized APR**: $((1 + r_{\text{daily}})^{365} - 1) \times 100$ and **Nominal Annualized APR**: $r_{\text{daily}} \times 365 \times 100$.
4. **Merchant Acceptance Before Payout**:
   - After lender approval/adjustment, the merchant must explicitly accept the final KFS terms before the simulated supplier payout is released.

---

## How to Run Locally

### 1. Environment Setup
Copy `.env.example` to `.env` (leave `AI_DEMO_MODE=true` for zero-cost deterministic demo responses, or set `AI_DEMO_MODE=false` with `OPENAI_API_KEY` for live Vision OCR, Whisper STT, and `tts-1` Soundbox audio).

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

## Honest Limitations

- **Simulated Paytm & Lender Infrastructure**: QR transaction histories (unless uploaded via CSV), supplier registry verification, payout/UTR settlement, and repayment webhooks are simulated locally rather than connected to live Paytm or NBFC production APIs.
- **Projected Repayments**: The daily sales-linked repayment schedule is a forward projection from historical average daily QR inflows.
- **Synthetic Stress Test**: The 200-merchant multi-shock backtest (`10%–40%` shocks) in the Impact tab is a **synthetic policy simulation** (not live pilot evidence).
- **Database**: Tested extensively on SQLite; Neon PostgreSQL support is included via `DATABASE_URL` and `schema_postgres.sql` (experimental for cloud deployment).

---

## License
[MIT](LICENSE)
