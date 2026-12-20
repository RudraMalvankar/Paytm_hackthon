import { actorContext } from "./context.js";
import express from "express";
import cors from "cors";
import { fileURLToPath } from "node:url";
import { attachActor, DEMO_USERS, signJwt, requireOwnership, validateProductionConfig } from "./middleware/auth.js";
import workflowRoutes from "./routes/workflow.js";
import integrationRoutes from "./routes/integrations.js";

function createRateLimiter({ windowMs = 60_000, max = 120 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || "local";
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({
        error: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests, please try again shortly.",
      });
    }
    next();
  };
}

export function createApp() {
  validateProductionConfig();
  const app = express();
  const allowedOrigins = (
    process.env.ALLOWED_ORIGINS ||
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:4173,http://127.0.0.1:4173"
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error(`Not allowed by CORS: ${origin}`));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Idempotency-Key",
        "X-Actor-Role",
        "X-Actor-Id",
        "X-Internal-Token",
      ],
    })
  );
  app.options("*", cors());
  app.use(express.json({ limit: "10mb" }));
  app.use(
    createRateLimiter({
      windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
      max: Number(process.env.RATE_LIMIT_MAX || 120),
    })
  );
  app.use(attachActor);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "stockbridge-api-gateway" });
  });

  const DEMO_MERCHANT_IDS = new Set([
    "M-RAMESH-001",
    "M-SUNITA-002",
    "M-VIKRAM-003",
    "M-PATEL-004",
  ]);

  app.post("/api/auth/login", (req, res) => {
    if (process.env.NODE_ENV === "production") return res.status(403).json({ error: "Demo login is disabled in production" });
    const role = String(req.body?.role || "merchant").toLowerCase();
    const user = DEMO_USERS[role];
    if (!user) {
      return res.status(400).json({ error: "INVALID_ROLE", message: "Supported demo roles: merchant, lender, admin" });
    }
    let actorId = user.actorId;
    if (role === "merchant" && req.body?.actorId) {
      const requested = String(req.body.actorId).trim();
      if (!DEMO_MERCHANT_IDS.has(requested)) {
        return res.status(400).json({ error: "INVALID_DEMO_STORE", message: "Unknown demo store ID" });
      }
      actorId = requested;
    }
    const token = signJwt({ role: user.role, actorId });
    res.json({ token, role: user.role, actorId, name: user.name });
  });

  app.use("/api", requireOwnership);
  app.use((req, res, next) => actorContext.run(req.actor, next));
  app.use("/api/workflow", workflowRoutes);
  app.use("/api", integrationRoutes);

  return app;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain && process.env.NODE_ENV !== "test") {
  const PORT = process.env.PORT || 4000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Paytm StockBridge API Gateway listening on http://localhost:${PORT}`);
  });
}
