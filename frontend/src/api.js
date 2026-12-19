const BASE = import.meta.env.VITE_API_BASE || "/api";
const tokenPromiseCache = {};

async function getToken(role = "merchant") {
  if (!tokenPromiseCache[role]) {
    tokenPromiseCache[role] = fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to authenticate demo session");
        const data = await res.json();
        return data.token;
      })
      .catch((err) => {
        delete tokenPromiseCache[role];
        throw err;
      });
  }
  return tokenPromiseCache[role];
}

async function request(path, options = {}, role = "merchant") {
  const token = await getToken(role);
  const { headers: optHeaders, ...restOptions } = options;
  const res = await fetch(`${BASE}${path}`, {
    ...restOptions,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(optHeaders || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || data.message || "Request failed");
  }
  return data;
}

export const api = {
  getApplication: (id) => request(`/workflow/applications/${id}`),
  acceptTerms: (id) => request(`/workflow/applications/${id}/accept`, { method: "POST" }),
  getMerchants: () => request("/merchants"),
  getMerchantDetail: (id) => request(`/merchants/${id}`),
  getSuppliers: () => request("/suppliers"),
  getTrigger: (merchantId) => request(`/workflow/triggers/${merchantId}`),
  extractInvoice: (payload) =>
    request("/workflow/extract", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  extractInvoiceImage: (payload) =>
    request("/workflow/extract-image", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  extractInvoiceAudio: (payload) =>
    request("/workflow/extract-audio", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  recordConsent: (payload) =>
    request("/workflow/consent", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  withdrawConsent: (payload) =>
    request("/workflow/consent/withdraw", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getAffordability: (merchantId) => request(`/workflow/affordability/${merchantId}`),
  optimizeOrder: (payload) =>
    request("/workflow/optimize", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  explainOffer: (payload) =>
    request("/workflow/explain", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  speakOffer: (payload) =>
    request("/workflow/speak", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  uploadQrCsv: (merchantId, csvText) =>
    request(`/workflow/merchants/${merchantId}/qr-upload`, { method: "POST", body: JSON.stringify({ csv_text: csvText }) }, "merchant"),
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
