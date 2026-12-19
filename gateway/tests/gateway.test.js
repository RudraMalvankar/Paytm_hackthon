import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../src/server.js";

test("Gateway health, JWT authentication, and RBAC enforcement", async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${base}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, "ok");

    // Unauthenticated request must return 401
    const unauthRes = await fetch(`${base}/api/lender/applications/APP-1/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "APPROVE" }),
    });
    assert.equal(unauthRes.status, 401);

    // Login as merchant -> get JWT
    const loginRes = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "merchant" }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    // Merchant JWT must be forbidden (403) from making lender decisions
    const forbiddenRes = await fetch(`${base}/api/lender/applications/APP-1/decide`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ decision: "APPROVE" }),
    });
    assert.equal(forbiddenRes.status, 403);
    const errBody = await forbiddenRes.json();
    assert.equal(errBody.error, "FORBIDDEN");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});


test("Merchant identity binds both path and body", async () => {
  const { requireOwnership } = await import("../src/middleware/auth.js");
  const req = { actor: { authenticated: true, role: "merchant", actorId: "M-A" },
    path: "/api/workflow/merchants/M-B/qr-upload", body: { merchant_id: "M-A" } };
  let status;
  const res = { status(code) { status = code; return this; }, json() {} };
  requireOwnership(req, res, () => { throw new Error("Ownership mismatch accepted"); });
  assert.equal(status, 403);
});
