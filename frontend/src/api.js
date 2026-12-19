const BASE = "/api";
const tokenCache = {};

async function getToken(role = "merchant") {
  if (tokenCache[role]) return tokenCache[role];
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
  if (!res.ok) throw new Error("Failed to authenticate demo session");
  const data = await res.json();
  tokenCache[role] = data.token;
  return data.token;
}

async function request(path, options = {}, role = "merchant") {
  const token = await getToken(role);
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || "Request failed");
  }
  return data;
}

export const api = {
  getMerchants: () => request("/merchants"),
  getMerchantDetail: (id) => request(`/merchants/${id}`),
  getSuppliers: () => request("/suppliers"),
  getTrigger: (merchantId) => request(`/workflow/triggers/${merchantId}`),
  extractInvoice: (payload) =>
    request("/workflow/extract", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  recordConsent: (payload) =>
    request("/workflow/consent", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  withdrawConsent: (payload) =>
    request("/workflow/consent/withdraw", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getAffordability: (merchantId) => request(`/workflow/affordability/${merchantId}`),
  optimizeOrder: (payload) =>
    request("/workflow/optimize", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  explainOffer: (payload) =>
    request("/workflow/explain", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  confirmApplication: (payload) =>
    request("/workflow/confirm", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getApplications: () => request("/lender/applications", {}, "lender"),
  getLenderReasoning: (payload) =>
    request("/lender/reasoning", { method: "POST", body: JSON.stringify(payload) }, "lender"),
  decideApplication: (id, payload, idempotencyKey) =>
    request(
      `/lender/applications/${id}/decide`,
      {
        method: "POST",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
        body: JSON.stringify(payload),
      },
      "lender"
    ),
  getPayouts: () => request("/payouts", {}, "lender"),
  getRepayments: (appId) => request(`/repayments${appId ? `?application_id=${appId}` : ""}`, {}, "lender"),
  simulateRepayment: (repayId) => request(`/repayments/${repayId}/simulate-pay`, { method: "POST" }, "lender"),
  getAuditLogs: () => request("/audit-logs", {}, "admin"),
  getPilotMetrics: () => request("/pilot/metrics", {}, "admin"),
  getBacktest: () => request("/backtest", {}, "admin"),
};
