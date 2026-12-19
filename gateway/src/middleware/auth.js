import crypto from "node:crypto";

const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-in-production-stockbridge-secret";

export const DEMO_USERS = {
  merchant: { actorId: "M-RAMESH-001", role: "merchant", name: "Ramesh Gupta" },
  lender: { actorId: "LENDER-FINBRIDGE-01", role: "lender", name: "FinBridge Credit Officer" },
  admin: { actorId: "ADMIN-01", role: "admin", name: "StockBridge Compliance Admin" },
};

function base64UrlEncode(input) {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input) {
  return Buffer.from(input, "base64url").toString("utf8");
}

export function signJwt(payload, expiresInSeconds = 86400) {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const sig = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");
  const [header, body, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error("Invalid signature");
  }
  const decoded = JSON.parse(base64UrlDecode(body));
  if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("Token expired");
  }
  return decoded;
}

export function attachActor(req, _res, next) {
  const authHeader = req.headers.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    try {
      const decoded = verifyJwt(authHeader.slice(7).trim());
      req.actor = {
        role: String(decoded.role || "").toLowerCase(),
        actorId: String(decoded.actorId || ""),
        authenticated: true,
      };
      return next();
    } catch {
      req.actor = null;
      return next();
    }
  }
  req.actor = null;
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.actor || !req.actor.authenticated) {
      return res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Valid Bearer JWT token is required.",
      });
    }
    if (!allowedRoles.includes(req.actor.role)) {
      return res.status(403).json({
        error: "FORBIDDEN",
        message: `Role '${req.actor.role}' is not permitted to perform this action. Required: ${allowedRoles.join(", ")}`,
      });
    }
    next();
  };
}

export function requireOwnership(req, res, next) {
  if (!req.actor?.authenticated) return res.status(401).json({ error: "Authentication required" });
  if (req.actor.role === "merchant") {
    const match = req.path.match(/\/(?:merchants|affordability|triggers)\/([^/]+)/);
    const merchantIds = [req.body?.merchant_id, match ? decodeURIComponent(match[1]) : null].filter(Boolean);
    if (merchantIds.some(id => id !== req.actor.actorId)) return res.status(403).json({ error: "Merchant ownership mismatch" });
  }
  next();
}

export function validateProductionConfig() {
  if (process.env.NODE_ENV === "production" && (!process.env.JWT_SECRET || JWT_SECRET.startsWith("dev-only-") || !process.env.INTERNAL_API_TOKEN || process.env.INTERNAL_API_TOKEN === "local-demo-internal-token")) {
    throw new Error("Production requires configured JWT_SECRET and INTERNAL_API_TOKEN");
  }
}
