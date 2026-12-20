import express from "express";
import { requireRole } from "../middleware/auth.js";
import { proxyJson } from "./workflow.js";

const router = express.Router();

router.get("/merchants", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/merchants"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/merchants/:id", async (req, res) => {
  try {
    res.json(await proxyJson(`/db/merchants/${encodeURIComponent(req.params.id)}`));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/suppliers", async (_req, res) => {
  try {
    res.json(await proxyJson("/db/suppliers"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/lender/applications", requireRole("lender", "admin"), async (_req, res) => {
  try {
    res.json(await proxyJson("/db/applications"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/lender/reasoning", requireRole("lender", "admin"), async (req, res) => {
  try {
    res.json(
      await proxyJson("/ai/lender-reasoning", {
        method: "POST",
        body: JSON.stringify(req.body),
      })
    );
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/lender/applications/:id/decide", requireRole("lender", "admin"), async (req, res) => {
  try {
    const payload = {
      ...req.body,
      actor_id: req.actor.actorId,
    };
    const headers = {};
    if (req.headers["idempotency-key"]) {
      headers["Idempotency-Key"] = String(req.headers["idempotency-key"]);
    }
    const data = await proxyJson(`/db/applications/${encodeURIComponent(req.params.id)}/decide`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/payouts", requireRole("lender", "admin"), async (_req, res) => {
  try {
    res.json(await proxyJson("/db/payouts"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/repayments", requireRole("lender", "admin"), async (req, res) => {
  try {
    const qs = req.query.application_id ? `?application_id=${encodeURIComponent(req.query.application_id)}` : "";
    res.json(await proxyJson(`/db/repayments${qs}`));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/repayments/:id/simulate-pay", requireRole("lender", "admin"), async (req, res) => {
  try {
    res.json(await proxyJson(`/db/repayments/${encodeURIComponent(req.params.id)}/simulate-pay`, { method: "POST" }));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/audit-logs", requireRole("admin", "lender"), async (_req, res) => {
  try {
    res.json(await proxyJson("/db/audit-logs"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/backtest", async (_req, res) => {
  try {
    res.json(await proxyJson("/ai/backtest"));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/stream-status", requireRole("admin"), async (_req,res) => {
  try { res.json(await proxyJson("/db/stream-status")); }
  catch (err) { res.status(err.status || 503).json({error:err.message}); }
});

router.get("/pilot/metrics", async (_req, res) => {
  try {
    const apps = await proxyJson("/db/applications");
    const totalRequested = apps.reduce((s, a) => s + (a.requested_loan || 0), 0);
    const totalSaved = apps.reduce((s, a) => s + (a.savings_amount || 0), 0);
    const borrowingReductionPct = totalRequested > 0 ? Number(((totalSaved / totalRequested) * 100).toFixed(1)) : 0.0;

    res.json({
      pilot_window_days: 60,
      target_merchants: 200,
      is_simulation: true,
      live_applications_count: apps.length,
      label: "Local demo applications",
      total_borrowing_saved_inr: totalSaved,
      avg_borrowing_reduction_pct: borrowingReductionPct,
      targets: [
        { metric: "Suitable Financing Completion", target: "+10 pts", status: "TARGET" },
        { metric: "Unnecessary Borrowing Reduction", target: "-15%", current_session: `-${borrowingReductionPct}%`, status: "DEMO_SESSION" },
        { metric: "Processing Time", target: "-30%", status: "TARGET" },
        { metric: "Merchant Satisfaction", target: "80%+", status: "TARGET" },
      ],
    });
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

export default router;
