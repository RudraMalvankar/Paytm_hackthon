const BASE = "/api";

async function request(path, options = {}, role = "merchant") {
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      "x-role": role,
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
  extractInvoice: (payload) =>
    request("/workflow/extract", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  recordConsent: (payload) =>
    request("/workflow/consent", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getAffordability: (merchantId) => request(`/workflow/affordability/${merchantId}`),
  optimizeOrder: (payload) =>
    request("/workflow/optimize", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  confirmApplication: (payload) =>
    request("/workflow/confirm", { method: "POST", body: JSON.stringify(payload) }, "merchant"),
  getApplications: () => request("/lender/applications", {}, "lender"),
  decideApplication: (id, payload) =>
    request(`/lender/applications/${id}/decide`, { method: "POST", body: JSON.stringify(payload) }, "lender"),
  getPayouts: () => request("/payouts", {}, "lender"),
  getRepayments: (appId) => request(`/repayments${appId ? `?application_id=${appId}` : ""}`, {}, "lender"),
  simulateRepayment: (repayId) => request(`/repayments/${repayId}/simulate-pay`, { method: "POST" }, "lender"),
  getAuditLogs: () => request("/audit-logs", {}, "admin"),
  getPilotMetrics: () => request("/pilot/metrics", {}, "admin"),
};
