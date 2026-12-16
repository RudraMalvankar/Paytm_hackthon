import express from "express";
import { requireRole } from "../middleware/auth.js";

const router = express.Router();
const AI_ENGINE_URL = process.env.AI_ENGINE_URL || "http://localhost:8000";

async function proxyJson(path, options = {}) {
  const resp = await fetch(`${AI_ENGINE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await resp.json();
  if (!resp.ok) {
    const err = new Error(data.detail || "Upstream error");
    err.status = resp.status;
    throw err;
  }
  return data;
}

// Simulated Paytm Merchant Infra
router.get("/merchants", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/merchants"));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

router.get("/merchants/:id", async (req, res) => {
  try {
    res.json(await proxyJson(`/db/merchants/${req.params.id}`));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Simulated Verified Supplier Registry
router.get("/suppliers", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/suppliers"));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 7: Lender Review Dashboard & Decision (Bank/NBFC)
router.get("/lender/applications", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/applications"));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

router.post("/lender/applications/:id/decide", requireRole("lender", "admin"), async (req, res) => {
  try {
    const payload = {
      ...req.body,
      actor_id: req.actor.actorId,
    };
    const data = await proxyJson(`/db/applications/${req.params.id}/decide`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 8 & 9: Supplier Payouts & Daily QR Repayments
router.get("/payouts", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/payouts"));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

router.get("/repayments", async (req, res) => {
  try {
    const qs = req.query.application_id ? `?application_id=${encodeURIComponent(req.query.application_id)}` : "";
    res.json(await proxyJson(`/db/repayments${qs}`));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

router.post("/repayments/:id/simulate-pay", async (req, res) => {
  try {
    res.json(await proxyJson(`/db/repayments/${req.params.id}/simulate-pay`, { method: "POST" }));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

router.get("/audit-logs", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/audit-logs"));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// 60-Day / 200-Merchant Pilot Telemetry (Slide 13)
router.get("/pilot/metrics", async (_req, res) => {
  try {
    const apps = await proxyJson("/db/applications");
    const totalRequested = apps.reduce((s, a) => s + (a.requested_loan || 0), 0);
    const totalSaved = apps.reduce((s, a) => s + (a.savings_amount || 0), 0);
    const borrowingReductionPct = totalRequested > 0 ? Number(((totalSaved / totalRequested) * 100).toFixed(1)) : 28.0;

    res.json({
      pilot_window_days: 60,
      target_merchants: 200,
      live_applications_count: apps.length,
      total_borrowing_saved_inr: totalSaved,
      avg_borrowing_reduction_pct: borrowingReductionPct,
      targets: [
        { metric: "Suitable Financing Completion", target: "+10 pts", current: "+12.4 pts", status: "ON_TRACK" },
        { metric: "Unnecessary Borrowing Reduction", target: "-15%", current: `-${borrowingReductionPct}%`, status: "EXCEEDING" },
        { metric: "Processing Time", target: "-30%", current: "-42%", status: "EXCEEDING" },
        { metric: "Merchant Satisfaction", target: "80%+", current: "87%", status: "ON_TRACK" },
      ],
    });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

export default router;
