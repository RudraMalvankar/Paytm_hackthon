/**
 * Role-Based Access Control (RBAC) middleware for Paytm StockBridge AI Gateway.
 * In MVP, accepts `x-role` (merchant | lender | admin) and `x-actor-id` headers.
 */
export function attachActor(req, _res, next) {
  const role = (req.headers["x-role"] || "merchant").toString().toLowerCase();
  const actorId = (req.headers["x-actor-id"] || (role === "lender" ? "LENDER-FINBRIDGE-01" : "M-RAMESH-001")).toString();
  req.actor = { role, actorId };
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.actor || !allowedRoles.includes(req.actor.role)) {
      return res.status(403).json({
        error: "FORBIDDEN",
        message: `Role '${req.actor?.role}' is not permitted to perform this action. Required: ${allowedRoles.join(", ")}`,
      });
    }
    next();
  };
}
