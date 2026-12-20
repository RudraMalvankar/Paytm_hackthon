from pathlib import Path
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

NAVY = RGBColor(0x00, 0x29, 0x70)
DARK_NAVY = RGBColor(0x00, 0x1B, 0x4D)
CYAN = RGBColor(0x00, 0xBA, 0xF2)
BG = RGBColor(0xF4, 0xF7, 0xFB)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
INK = RGBColor(0x0F, 0x17, 0x2A)
MUTED = RGBColor(0x47, 0x55, 0x69)
BORDER = RGBColor(0xCB, 0xD5, 0xE1)
SKY = RGBColor(0xF0, 0xF9, 0xFF)
GREEN_BG = RGBColor(0xEC, 0xFD, 0xF5)
GREEN = RGBColor(0x05, 0x96, 0x69)
ROSE_BG = RGBColor(0xFF, 0xF1, 0xF2)
ROSE = RGBColor(0xBE, 0x12, 0x3C)
AMBER_BG = RGBColor(0xFF, 0xFB, 0xEB)

BASE_DIR = Path(__file__).resolve().parent
ASSETS = BASE_DIR / "assets"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def set_bg(slide, color):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_header(slide, title, subtitle):
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.65))
    bar.fill.solid()
    bar.fill.fore_color.rgb = WHITE
    bar.line.color.rgb = BORDER

    tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.14), Inches(6), Inches(0.4))
    tf = tb.text_frame
    p = tf.paragraphs[0]
    p.text = "Paytm StockBridge AI"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = NAVY

    rb = slide.shapes.add_textbox(Inches(7.0), Inches(0.14), Inches(5.8), Inches(0.4))
    rtf = rb.text_frame
    rp = rtf.paragraphs[0]
    rp.alignment = PP_ALIGN.RIGHT
    rp.text = "PS-3: Credit — Grow the Book & Segments"
    rp.font.size = Pt(12)
    rp.font.bold = True
    rp.font.color.rgb = CYAN

    tt = slide.shapes.add_textbox(Inches(0.6), Inches(0.85), Inches(12.1), Inches(0.95))
    ttf = tt.text_frame
    ttf.word_wrap = True
    p1 = ttf.paragraphs[0]
    p1.text = title
    p1.font.size = Pt(28)
    p1.font.bold = True
    p1.font.color.rgb = NAVY

    p2 = ttf.add_paragraph()
    p2.text = subtitle
    p2.font.size = Pt(14)
    p2.font.color.rgb = MUTED


def add_card(slide, left, top, width, height, title, bullets=None, big_num=None, fill=WHITE, title_color=NAVY, text_color=INK):
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    card.adjustments[0] = 0.04
    card.fill.solid()
    card.fill.fore_color.rgb = fill
    card.line.color.rgb = BORDER if fill != NAVY else NAVY

    tb = slide.shapes.add_textbox(Inches(left + 0.25), Inches(top + 0.2), Inches(width - 0.5), Inches(height - 0.4))
    tf = tb.text_frame
    tf.word_wrap = True

    p = tf.paragraphs[0]
    p.text = title
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = title_color

    if big_num:
        pn = tf.add_paragraph()
        pn.text = big_num
        pn.font.size = Pt(30)
        pn.font.bold = True
        pn.font.color.rgb = CYAN if fill == NAVY else NAVY
        pn.space_before = Pt(6)
        pn.space_after = Pt(6)

    for b in (bullets or []):
        pb = tf.add_paragraph()
        pb.text = f"• {b}"
        pb.font.size = Pt(13.5)
        pb.font.color.rgb = text_color
        pb.space_before = Pt(6)


def add_notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


# SLIDE 1: TITLE
s1 = prs.slides.add_slide(BLANK)
set_bg(s1, DARK_NAVY)
tb1 = s1.shapes.add_textbox(Inches(0.9), Inches(1.4), Inches(11.5), Inches(4.5))
tf1 = tb1.text_frame
tf1.word_wrap = True
p = tf1.paragraphs[0]
p.text = "PAYTM BUILD FOR INDIA AI HACKATHON • MUMBAI • PS-3"
p.font.size = Pt(14)
p.font.bold = True
p.font.color.rgb = CYAN

p = tf1.add_paragraph()
p.text = "Paytm StockBridge AI"
p.font.size = Pt(52)
p.font.bold = True
p.font.color.rgb = WHITE
p.space_before = Pt(14)

p = tf1.add_paragraph()
p.text = "Finance the need, not unnecessary debt."
p.font.size = Pt(26)
p.font.bold = True
p.font.color.rgb = CYAN
p.space_before = Pt(8)

p = tf1.add_paragraph()
p.text = "Embedded, surplus-safe working capital that shows up at the restock moment—and refuses to let a Kirana merchant over-borrow."
p.font.size = Pt(18)
p.font.color.rgb = RGBColor(0xCB, 0xD5, 0xE1)
p.space_before = Pt(16)

p = tf1.add_paragraph()
p.text = "Team: TheNextBigThing (Rudra, Sweta, Bhoomi)  |  OpenAI Vision + Whisper + TTS  •  Sarvam AI  •  Neon PostgreSQL"
p.font.size = Pt(13)
p.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
p.space_before = Pt(26)
add_notes(s1, "10s hook: Every lender pushes the maximum loan a merchant can barely survive. StockBridge uses Paytm QR cash flows and AI order optimisation to tell a merchant to borrow less, pay only as sales come in, and settle the supplier in one tap.")


# SLIDE 2: USER & PROBLEM
s2 = prs.slides.add_slide(BLANK)
set_bg(s2, BG)
add_header(s2, "The User & The Broken Status Quo", "Why Kirana merchants either get rejected or trapped in unnecessary working-capital debt")
add_card(
    s2, 0.6, 2.0, 5.9, 4.9,
    "Meet Ramesh Gupta (Pune Kirana)",
    big_num="₹3,260 / day",
    bullets=[
        "Average Paytm UPI QR inflow; ₹12,000/mo stated rent, utilities & EMIs.",
        "Receives a ₹35,000 wholesale supplier invoice before peak demand.",
        "Has ₹10,000 cash on hand → faces a ₹25,000 funding gap.",
        "Needs stock today, not a 5-day generic loan application.",
    ],
)
add_card(
    s2, 6.8, 2.0, 5.9, 4.9,
    "What Is Broken Today",
    fill=NAVY, title_color=WHITE, text_color=RGBColor(0xE2, 0xE8, 0xF0),
    bullets=[
        "Over-borrowing by design: traditional lenders fund the entire ₹25,000 blindly, ignoring volatile daily margins.",
        "'Apply & Wait' friction: merchants must apply separately instead of seeing available credit at order time.",
        "Cash diversion risk: cash-in-bank loans make lenders cautious, shutting out thin-file micro-enterprises.",
    ],
)
add_notes(s2, "20s: Meet Ramesh Gupta, a Kirana owner in Pune. Before a restock he gets a ₹35,000 bill, has ₹10,000 cash, and needs ₹25,000. Traditional loans fund the whole invoice blindly or reject him.")


# SLIDE 3: THE RIGHT MOMENT
s3 = prs.slides.add_slide(BLANK)
set_bg(s3, BG)
add_header(s3, "The Right Moment: From 'Apply' → 'Available'", "Credit surfaces inside the restocking workflow—gated by explicit DPDP consent")
add_card(
    s3, 0.6, 2.0, 5.5, 4.9,
    "1. Date-Aware Seasonal Trigger",
    big_num="Makar Sankranti · 26d",
    fill=SKY,
    bullets=[
        "Pre-consent: generic calendar reminder only (zero personal data touched).",
        "Post-consent: surfaces ₹19,000 Available (45d) with real +8.1% 7d vs. 28d QR trend.",
        "Supplier Bill Arrival: bill photo, Hindi/Marathi voice note, or CSV upload triggers instant cart optimisation.",
    ],
)
s3.shapes.add_picture(str(ASSETS / "ui-step1.png"), Inches(6.4), Inches(2.0), width=Inches(6.3))
add_notes(s3, "20s: StockBridge flips 'apply for a loan' into 'money is available'. Our festival calendar detects Makar Sankranti 26 days out, checks consented 7d vs 28d QR trends (+8.1%), and surfaces ₹19,000 pre-qualified right inside the restock flow.")


# SLIDE 4: AI CORE & ORDER OPTIMISER
s4 = prs.slides.add_slide(BLANK)
set_bg(s4, BG)
add_header(s4, "The Product & AI Core: 'Borrow Less, Stock Smarter'", "If AI is removed, the product no longer works — yet credit limits stay 100% deterministic")
s4.shapes.add_picture(str(ASSETS / "ui-step3.png"), Inches(0.6), Inches(2.0), width=Inches(6.3))
add_card(
    s4, 7.2, 2.0, 5.5, 4.9,
    "How AI & Deterministic Math Work Together",
    bullets=[
        "Multimodal Extraction: Bill photo OCR (gpt-4o-mini Vision) + Hindi/Marathi voice (whisper-1 / sarvam-105b).",
        "Constrained Order Optimiser: Protects essential staples 100%, trims optional/excess SKUs to fit Cash + Safe Limit.",
        "Result: ₹35,000 order → ₹29,000 plan → ₹19,000 loan (24% less debt; 28% in controlled test fixture).",
        "Paytm Soundbox Voice: Speaks grounded Hindi/Marathi offer aloud (tts-1 + Devanagari numeric guard).",
    ],
)
add_notes(s4, "40s: Remove AI and the product stops working. Vision reads bill photos, Whisper/Sarvam parses Hindi & Marathi voice orders, and our deterministic optimiser protects essentials while trimming optional packs—cutting Ramesh's borrowing by 24-28%.")


# SLIDE 5: WATERFALL & SALES-LINKED REPAYMENT
s5 = prs.slides.add_slide(BLANK)
set_bg(s5, BG)
add_header(s5, "Limit Waterfall & Sales-Linked Trust", "Transparent math the merchant understands in 5 seconds + repayment that flexes with daily sales")
wf_items = [
    ("Monthly QR Inflow", "₹97,848", WHITE, NAVY),
    ("32% Retention (Haircut)", "₹28,807", WHITE, NAVY),
    ("− Fixed Obligations", "₹12,000", ROSE_BG, ROSE),
    ("= Net Surplus / mo", "₹16,807", GREEN_BG, GREEN),
    ("80% Cap (45d)", "₹19,000", SKY, NAVY),
]
for idx, (lbl, val, bg_c, val_c) in enumerate(wf_items):
    add_card(s5, 0.6 + idx * 2.45, 2.0, 2.3, 1.8, lbl, big_num=val, fill=bg_c, title_color=val_c)

add_card(
    s5, 0.6, 4.1, 5.9, 2.7,
    "'What If Sales Drop?' Slider (0%–40%)",
    fill=GREEN_BG, title_color=GREEN,
    bullets=[
        "If daily QR drops 20% (₹3,262 → ₹2,609), daily auto-deduction (13.36%) drops from ₹436 → ₹349 automatically.",
        "Partial payments & shortfalls are tracked transparently without punitive hidden fees.",
    ],
)
add_card(
    s5, 6.8, 4.1, 5.9, 2.7,
    "On-Time Graduation Loop",
    fill=AMBER_BG,
    bullets=[
        "Closing a cycle on time unlocks +5% limit headroom per cycle (up to +10%, capped at 85% surplus).",
        "Rewards disciplined merchants while keeping repayment capacity strictly protected.",
    ],
)
add_notes(s5, "30s: Every rupee is transparent in the 5-step Cash-Flow Waterfall, the 'What If Sales Drop?' slider shows daily deductions shrink proportionally when sales dip, and on-time repayment unlocks a graduation bonus.")


# SLIDE 6: ARCHITECTURE & GUARDRAILS
s6 = prs.slides.add_slide(BLANK)
set_bg(s6, BG)
add_header(s6, "Architecture & Zero-Hallucination Guardrails", "LLM extracts & explains; deterministic Python computes limits & APR; Regulated NBFC decides")
add_card(s6, 0.6, 2.0, 3.9, 4.9, "1. Security & Consent", bullets=[
    "HS256 JWT RBAC + identity binding",
    "Scoped DPDP consent & withdrawal",
    "PII redacted before LLM calls",
    "Prompt-injection schema & cap tests",
])
add_card(s6, 4.7, 2.0, 3.9, 4.9, "2. Cloud Persistence", bullets=[
    "Neon PostgreSQL (connection pooled)",
    "DB-backed Idempotency-Key",
    "SHA-256 hash-chained audit logs",
    "Write-time PII masking",
])
add_card(s6, 8.8, 2.0, 3.9, 4.9, "3. Illustrative KFS & Fraud", bullets=[
    "Exact IRR Effective & Nominal APR",
    "Full 30/45/60-day schedule",
    "Round-tripping & duplicate checks",
    "Instant pre-qualified KFS acceptance",
])
add_notes(s6, "20s: React + Vite talks via HS256 JWT to our Node Gateway, calling FastAPI + Neon PostgreSQL. PII is redacted before LLM calls, numbers are verified with a Devanagari numeric guard, and every audit log is SHA-256 hash-chained.")


# SLIDE 7: WHY PAYTM & REGULATORY REALISM
s7 = prs.slides.add_slide(BLANK)
set_bg(s7, BG)
add_header(s7, "Why Paytm Wins & Regulatory Realism", "Built for India's Digital Lending & DPDP framework from day one")
add_card(s7, 0.6, 2.0, 5.9, 4.9, "Paytm's Unfair Advantage", bullets=[
    "First-Party QR Data: millions of merchants already show daily UPI QR inflows—zero cold-start underwriting.",
    "Soundbox Distribution: native regional voice surface to deliver restock offers & repayment alerts.",
    "Closed-Loop Supplier VPAs: direct supplier settlement prevents cash diversion.",
    "Zero-CAC distribution embedded inside Paytm for Business.",
])
add_card(s7, 6.8, 2.0, 5.9, 4.9, "RBI & DPDP Alignment", fill=SKY, bullets=[
    "LSP Role: Paytm distributes & underwrites UX; regulated NBFC partner sanctions & holds risk.",
    "Full KFS Before Acceptance: Principal, interest, financed fee, total payable & IRR APR shown upfront.",
    "Explicit Consent: unchecked by default; withdrawal stops new financial processing immediately.",
])
add_notes(s7, "20s: Paytm acts strictly as the LSP; FinBridge NBFC bears credit risk and issues the KFS. Paytm has first-party QR data, Soundbox voice distribution, and verified supplier VPAs.")


# SLIDE 8: BUSINESS CASE
s8 = prs.slides.add_slide(BLANK)
set_bg(s8, BG)
add_header(s8, "Market Size & Unit Economics", "All market and capture figures below are explicit illustrative assumptions")
add_card(s8, 0.6, 2.0, 3.9, 4.9, "Addressable Segment", big_num="~2M Kiranas", bullets=[
    "Out of 12M+ Paytm QR/Soundbox merchants, ~2M active Kiranas with ≥₹2,000/day turnover and regular restocks.",
])
add_card(s8, 4.7, 2.0, 3.9, 4.9, "12–24 Month Capture", big_num="~₹1,140 Cr/yr", fill=NAVY, title_color=WHITE, text_color=RGBColor(0xE2, 0xE8, 0xF0), bullets=[
    "100,000 merchants (5% capture) × ₹19,000 avg ticket × 6 restock cycles/year.",
])
add_card(s8, 8.8, 2.0, 3.9, 4.9, "Paytm LSP Economics", big_num="1.0%–1.5%", fill=GREEN_BG, title_color=GREEN, bullets=[
    "Distribution/origination fee per disbursed cycle with zero balance-sheet risk; NBFC earns 18% p.a. + 1% fee.",
])
add_notes(s8, "20s: Illustrative assumptions: targeting 2M active Kiranas, 5% capture at ₹19k avg ticket 6 times a year yields ~₹1,140 Cr annual volume and 1-1.5% LSP fee for Paytm.")


# SLIDE 9: STRESS TEST & PILOT
s9 = prs.slides.add_slide(BLANK)
set_bg(s9, BG)
add_header(s9, "Synthetic Stress Test & 60-Day Pilot Plan", "Synthetic simulation (not live pilot evidence) + clear 60-day go/no-go kill metrics")
add_card(s9, 0.6, 2.0, 5.9, 4.9, "200-Merchant Multi-Shock Stress Test (Seed 42)", bullets=[
    "Compares a 50%-of-inflow turnover lender vs. StockBridge (80% surplus cap + order optimiser) across 10%, 20%, 30%, 40% QR shocks.",
    "Lowers shortfall rates under shock using identical default definitions.",
    "Unlocks Newly Reachable (Partial Approval) merchants whom a rigid full-invoice lender declines.",
])
add_card(s9, 6.8, 2.0, 5.9, 4.9, "First Pilot: 60 Days, 200 Kiranas", bullets=[
    "Geography: Pune & Mumbai Kirana clusters.",
    "Kill Metric 1: Repayment completion rate ≥ 95%.",
    "Kill Metric 2: Unnecessary borrowing reduction ≥ 15%.",
    "Honest Limitations: simulated QR feeds (unless CSV uploaded), simulated NBFC payouts/UTR, and synthetic stress test.",
])
add_notes(s9, "25s: Our 200-merchant fixed-seed stress test across 10-40% shocks lowers shortfalls AND unlocks a Newly Reachable partial-approval segment. Next is a 60-day, 200-merchant Pune/Mumbai pilot.")


# SLIDE 10: CLOSE
s10 = prs.slides.add_slide(BLANK)
set_bg(s10, DARK_NAVY)
tb10 = s10.shapes.add_textbox(Inches(0.9), Inches(2.1), Inches(11.5), Inches(3.5))
tf10 = tb10.text_frame
tf10.word_wrap = True
p = tf10.paragraphs[0]
p.text = "LIVE PROTOTYPE READY"
p.font.size = Pt(14)
p.font.bold = True
p.font.color.rgb = CYAN

p = tf10.add_paragraph()
p.text = "Let's See StockBridge AI Live"
p.font.size = Pt(48)
p.font.bold = True
p.font.color.rgb = WHITE
p.space_before = Pt(12)

p = tf10.add_paragraph()
p.text = "http://localhost:5173/  •  Neon PostgreSQL  •  44+ Automated Tests"
p.font.size = Pt(22)
p.font.bold = True
p.font.color.rgb = CYAN
p.space_before = Pt(12)

p = tf10.add_paragraph()
p.text = "Thank you! Ready for live walkthrough & Q&A."
p.font.size = Pt(18)
p.font.color.rgb = RGBColor(0xCB, 0xD5, 0xE1)
p.space_before = Pt(20)
add_notes(s10, "Switch to http://localhost:5173/ for the live demo: Step 1 Makar Sankranti + Invoice/Voice -> Step 2 Consent + CSV -> Step 3 Waterfall + Sales-Drop Slider + Soundbox -> Instant KFS -> Pilot Stress Test.")

out_path = BASE_DIR / "Paytm_StockBridge_AI_Pitch.pptx"
prs.save(str(out_path))
print("SAVED:", out_path)
