const BASE = import.meta.env.VITE_API_BASE || "/api";
const tokenPromiseCache = {};
let activeMerchantId = "M-RAMESH-001";

async function getToken(role = "merchant") {
  const cacheKey = role === "merchant" ? `merchant:${activeMerchantId}` : role;
  if (!tokenPromiseCache[cacheKey]) {
    const body = role === "merchant" ? { role, actorId: activeMerchantId } : { role };
    tokenPromiseCache[cacheKey] = fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to authenticate demo session");
        const data = await res.json();
        return data.token;
      })
      .catch((err) => {
        delete tokenPromiseCache[cacheKey];
        throw err;
      });
  }
  return tokenPromiseCache[cacheKey];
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
  setActiveMerchant: (merchantId) => {
    if (merchantId) activeMerchantId = merchantId;
  },
  getApplication: (id) => request(`/workflow/applications/${id}`),
  cancelApplication: id => request(`/workflow/applications/${id}/cancel`, { method: "POST" }),
  productOptions: need => request("/workflow/product-options",{method:"POST",body:JSON.stringify(need)}),
  getRiskTieredOffer: (payload) => request("/workflow/risk-tiered-offer", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  businessApplication: expense => request("/workflow/business-applications",{method:"POST",body:JSON.stringify(expense)}),
  acceptTerms: (id, version) => request(`/workflow/applications/${id}/accept?terms_version=${encodeURIComponent(version)}`, { method: "POST" }),
  getMerchants: () => request("/merchants", {}, "admin"),
  getMerchantDetail: (id) => request(`/merchants/${id}`),
  getSuppliers: () => request("/suppliers"),
  recentOrder: id => request(`/workflow/merchants/${id}/recent-order`),
  changeOpportunity: (id,op,action) => request(`/workflow/merchants/${id}/opportunities/${op}/${action}`,{method:"POST"}),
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
  agentTurn: (payload) =>
    request("/workflow/agent/turn", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getCatalog: (festivalTag) =>
    request(`/workflow/catalog${festivalTag ? `?festival_tag=${encodeURIComponent(festivalTag)}` : ""}`),
  getReminders: (merchantId) => request(`/workflow/reminders/${encodeURIComponent(merchantId)}`),
  createReminder: (payload) =>
    request("/workflow/reminders", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getRepaymentSummary: (merchantId) =>
    request(`/workflow/merchants/${encodeURIComponent(merchantId)}/repayment-summary`),
  getMerchantApplications: (merchantId) =>
    request(`/workflow/merchants/${encodeURIComponent(merchantId)}/applications`),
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
  streamStatus: () => request("/stream-status",{},"admin"),
  getPilotMetrics: () => request("/pilot/metrics", {}, "admin"),
  getBacktest: () => request("/backtest", {}, "admin"),
};
