import express from "express";
import { requireRole } from "../middleware/auth.js";

const router = express.Router();
const AI_ENGINE_URL = process.env.AI_ENGINE_URL || "http://localhost:8000";

export async function proxyJson(path, options = {}, { timeoutMs = 15_000, retries = 1 } = {}) {
  let lastErr;
  const { headers: optHeaders, ...restOptions } = options;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(`${AI_ENGINE_URL}${path}`, {
        ...restOptions,
        headers: { "Content-Type": "application/json", ...(optHeaders || {}) },
        signal: controller.signal,
      });
      clearTimeout(timer);
      const data = await resp.json();
      if (!resp.ok) {
        const msg = Array.isArray(data.detail)
          ? data.detail.map((d) => d.msg || JSON.stringify(d)).join("; ")
          : data.detail || "AI Engine error";
        const err = new Error(msg);
        err.status = resp.status;
        throw err;
      }
      return data;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (err.status && err.status < 500) throw err;
    }
  }
  const out = new Error(lastErr?.name === "AbortError" ? "AI Engine request timed out" : "AI Engine unavailable");
  out.status = 503;
  throw out;
}

router.get("/triggers/:merchantId", async (req, res) => {
  try {
    res.json(await proxyJson(`/ai/triggers/${encodeURIComponent(req.params.merchantId)}`));
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/extract", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const payload = {
      ...req.body,
      merchant_id: req.body?.merchant_id || req.actor.actorId || "M-RAMESH-001",
    };
    const data = await proxyJson("/ai/extract-invoice", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/extract-image", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const payload = {
      ...req.body,
      merchant_id: req.body?.merchant_id || req.actor.actorId || "M-RAMESH-001",
    };
    const data = await proxyJson(
      "/ai/extract-invoice-image",
      { method: "POST", body: JSON.stringify(payload) },
      { timeoutMs: 25_000, retries: 0 }
    );
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/extract-audio", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const payload = {
      ...req.body,
      merchant_id: req.body?.merchant_id || req.actor.actorId || "M-RAMESH-001",
    };
    const data = await proxyJson(
      "/ai/extract-invoice-audio",
      { method: "POST", body: JSON.stringify(payload) },
      { timeoutMs: 25_000, retries: 0 }
    );
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/consent", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/db/consent", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/consent/withdraw", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/db/consent/withdraw", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.get("/affordability/:merchantId", async (req, res) => {
  try {
    const [cashflow, affordability] = await Promise.all([
      proxyJson(`/ai/cashflow/${encodeURIComponent(req.params.merchantId)}`),
      proxyJson(`/ai/affordability/${encodeURIComponent(req.params.merchantId)}`),
    ]);
    res.json({ cashflow, affordability });
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/optimize", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/ai/optimize-order", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/explain", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/ai/explain-offer", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/speak", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson(
      "/ai/speak",
      { method: "POST", body: JSON.stringify(req.body) },
      { timeoutMs: 25_000, retries: 0 }
    );
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/merchants/:id/qr-upload", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson(`/db/merchants/${encodeURIComponent(req.params.id)}/qr-upload`, {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

router.post("/confirm", requireRole("merchant", "admin"), async (req, res) => {
  try {
    const data = await proxyJson("/db/applications", {
      method: "POST",
      body: JSON.stringify(req.body),
    });
    res.status(201).json(data);
  } catch (err) {
    res.status(err.status || 503).json({ error: err.message });
  }
});

export default router;
