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
    const err = new Error(data.detail || "AI Engine error");
    err.status = resp.status;
    throw err;
  }
  return data;
}

// Step 1 & 2: Merchant input + Extraction + Anomaly check
router.post("/extract", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/ai/extract-invoice", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 3: Consent management + QR cash-flow data analysis
router.post("/consent", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/db/consent", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 3 & 4: Cashflow & Affordability analysis
router.get("/affordability/:merchantId", async (req, res) => {
  try {
    const [cashflow, affordability] = await Promise.all([
      proxyJson(`/ai/cashflow/${req.params.merchantId}`),
      proxyJson(`/ai/affordability/${req.params.merchantId}`),
    ]);
    res.json({ cashflow, affordability });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 5: Safe Order Optimisation
router.post("/optimize", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/ai/optimize-order", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

// Step 6: Merchant confirms & submits to Lender
router.post("/confirm", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/db/applications", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.status(201).json(data);
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

export default router;
