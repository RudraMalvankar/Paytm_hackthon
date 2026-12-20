import { useEffect, useState } from "react";
import { AlertTriangle, Building2, CheckCircle2, FileCheck2, IndianRupee, Loader2, Send, XCircle } from "lucide-react";
import { api } from "../api";

export default function LenderDashboard() {
  const [apps, setApps] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [selectedApp, setSelectedApp] = useState(null);
  const [adjustAmount, setAdjustAmount] = useState("");
  const [tenureDays, setTenureDays] = useState("");
  const [notes, setNotes] = useState("");
  const [reasoning, setReasoning] = useState("");
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [a, p] = await Promise.all([api.getApplications(), api.getPayouts()]);
      setApps(a);
      setPayouts(p);
      const target = selectedApp ? a.find((x) => x.id === selectedApp.id) || a[0] : a[0];
      setSelectedApp(target || null);
      if (target) {
        const rep = await api.getRepayments(target.id);
        setRepayments(rep);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectApp = async (app) => {
    setSelectedApp(app);
    setAdjustAmount(String(app.optimised_loan));
    setTenureDays(app.kfs?.tenure_days ? String(app.kfs.tenure_days) : "");
    setReasoning("");
    setRepayments([]);
    const rep = await api.getRepayments(app.id);
    setRepayments(rep);
    api
      .getLenderReasoning({
        merchant_name: app.merchant_name,
        avg_daily_inflow: app.avg_daily_inflow,
        net_surplus: app.net_surplus,
        safe_loan_limit: app.safe_loan_limit,
        optimised_loan: app.optimised_loan,
        savings_amount: app.savings_amount,
        anomaly_count: (app.anomalies || []).length,
      })
      .then((r) => setReasoning(r.summary))
      .catch(() => {});
  };

  const handleDecision = async (decision) => {
    if (!selectedApp) return;
    setActing(true);
    try {
      const idemKey = `decide-${selectedApp.id}-${decision}-${tenureDays || "auto"}`;
      await api.decideApplication(
        selectedApp.id,
        {
          decision,
          adjusted_loan: decision === "ADJUST" ? Number(adjustAmount) : undefined,
          tenure_days: tenureDays ? Number(tenureDays) : undefined,
          lender_notes: notes || `Decision: ${decision} via simulated lender review`,
        },
        idemKey
      );
      await loadData();
    } catch (err) {
      alert(err.message);
    } finally {
      setActing(false);
    }
  };

  const handleSimulateRepay = async (repayId) => {
    await api.simulateRepayment(repayId);
    if (selectedApp) {
      const rep = await api.getRepayments(selectedApp.id);
      setRepayments(rep);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
        <Loader2 className="w-8 h-8 animate-spin text-[#00BAF2] mx-auto" />
        <p className="text-sm text-slate-600 mt-2">Loading Lender Review Queue...</p>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      {/* Left: Applications Queue */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#002970]" />
            NBFC Credit Queue ({apps.length})
          </h2>
        </div>

        <div className="space-y-2.5">
          {apps.map((app) => (
            <button
              key={app.id}
              onClick={() => handleSelectApp(app)}
              className={`w-full text-left p-3.5 rounded-xl border transition ${
                selectedApp?.id === app.id
                  ? "border-[#00BAF2] bg-sky-50/50"
                  : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#002970]">{app.id}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    app.status === "DISBURSED"
                      ? "bg-emerald-50 text-emerald-700"
                      : app.status === "REJECTED"
                      ? "bg-rose-50 text-rose-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {app.status.replace(/_/g, " ")}
                </span>
              </div>
              <p className="font-semibold text-sm text-slate-900 mt-1">{app.merchant_name} — {app.business_name}</p>
              <div className="flex justify-between text-xs text-slate-500 mt-1">
                <span>Optimised Loan: ₹{app.optimised_loan.toLocaleString()}</span>
                <span className="text-emerald-700 font-medium">Saved ₹{app.savings_amount.toLocaleString()}</span>
              </div>
            </button>
          ))}
        </div>

        {/* Direct Supplier Payouts */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-500 tracking-wider">Recent Supplier Payouts</h3>
          {payouts.map((p) => (
            <div key={p.id} className="p-2.5 rounded-xl bg-slate-50 text-xs space-y-0.5">
              <div className="flex justify-between font-semibold text-slate-800">
                <span>{p.beneficiary_type === "merchant" ? "Merchant business expense" : p.supplier_name}</span>
                <span>₹{p.amount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-500 font-mono text-[11px]">
                <span>{p.utr_reference}</span>
                <span className="text-emerald-700 font-sans font-semibold">{p.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Application Detail, KFS, Decision, Repayment */}
      {selectedApp && (
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-slate-900">{selectedApp.business_name}</h3>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                    KYC: {selectedApp.kyc_status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedApp.product_type === "business_expense" ? <>{selectedApp.purpose} · {selectedApp.requested_tenure} days · {selectedApp.evidence}</> : <>Invoice {selectedApp.invoice_number} · {selectedApp.supplier_name} ({selectedApp.supplier_upi})</>}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Optimised Loan Request</p>
                <p className="text-2xl font-bold text-[#002970]">₹{selectedApp.optimised_loan.toLocaleString()}</p>
                <p className="text-[11px] text-emerald-700 font-medium">
                  Down from ₹{selectedApp.requested_loan.toLocaleString()} (Saved ₹{selectedApp.savings_amount.toLocaleString()})
                </p>
              </div>
            </div>

            {/* Fraud & Anomaly Signals Card */}
            <div className={`rounded-xl p-3.5 border space-y-1.5 ${selectedApp.anomalies?.length > 0 ? "bg-amber-50 border-amber-200" : "bg-emerald-50/50 border-emerald-200"}`}>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Fraud &amp; Anomaly Signals ({selectedApp.anomalies?.length || 0})
              </p>
              {selectedApp.anomalies?.length > 0 ? (
                selectedApp.anomalies.map((a, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>[{a.code} • {a.severity.toUpperCase()}] {a.message}</span>
                  </div>
                ))
              ) : (
                <p className="text-xs text-emerald-700 font-medium">
                  No duplicate invoices, unverified suppliers, or SKU concentration anomalies detected.
                </p>
              )}
            </div>

            <div className="bg-slate-50 rounded-xl p-4 space-y-1.5">
              <p className="text-xs font-bold uppercase text-slate-500">AI Underwriting Summary</p>
              {reasoning && <p className="text-xs text-[#002970] font-semibold">{reasoning}</p>}
              {selectedApp.explanations.map((ex, i) => (
                <p key={i} className="text-xs text-slate-700">• {ex}</p>
              ))}
            </div>

            {/* Step 7: Lender Decision Controls */}
            {selectedApp.status === "PENDING_LENDER_REVIEW" && (
              <div className="border-t border-slate-200 pt-4 space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Step 7: Bank/NBFC Credit Decision</h4>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="number"
                    placeholder="Adjust loan amount (₹)"
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={tenureDays}
                    onChange={(e) => setTenureDays(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Auto Surplus-Safe Tenure</option>
                    <option value="30">30 Days</option>
                    <option value="45">45 Days</option>
                    <option value="60">60 Days</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Policy notes (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => handleDecision("APPROVE")}
                    disabled={acting}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Approve terms for merchant acceptance
                  </button>
                  <button
                    onClick={() => handleDecision("ADJUST")}
                    disabled={acting || !adjustAmount}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#002970] text-white text-sm font-semibold hover:bg-blue-900 transition"
                  >
                    <Send className="w-4 h-4" />
                    Adjust & Approve
                  </button>
                  <button
                    onClick={() => handleDecision("REJECT")}
                    disabled={acting}
                    className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject
                  </button>
                </div>
              </div>
            )}

            {/* Key Fact Statement (KFS) */}
            {selectedApp.kfs && (
              <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <FileCheck2 className="w-4 h-4" />
                  Key Fact Statement (KFS) — {selectedApp.kfs.lender_name}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Sanctioned</span>
                    <strong>₹{selectedApp.kfs.sanctioned_amount.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Tenure / Rate</span>
                    <strong>{selectedApp.kfs.tenure_days}d @ {selectedApp.kfs.interest_rate_annual_pct}% p.a.</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Total Repayable</span>
                    <strong>₹{selectedApp.kfs.total_repayable.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Projected Sales-Linked</span>
                    <strong className="text-[#002970]">
                      {selectedApp.kfs.daily_qr_deduction_pct
                        ? `${selectedApp.kfs.daily_qr_deduction_pct}% of daily QR (~₹${selectedApp.kfs.avg_daily_qr_deduction}/d)`
                        : `₹${selectedApp.kfs.daily_qr_deduction}/day`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Effective / Nominal APR</span>
                    <strong className="text-[#002970]">
                      {selectedApp.kfs.apr_effective_pct ?? selectedApp.kfs.apr_pct}% eff.
                      {selectedApp.kfs.apr_nominal_pct ? ` / ${selectedApp.kfs.apr_nominal_pct}% nom.` : ""}
                    </strong>
                  </div>
                </div>
                {selectedApp.kfs.cooling_off_policy && (
                  <p className="text-[11px] text-slate-600 pt-1">{selectedApp.kfs.cooling_off_policy}</p>
                )}
              </div>
            )}
          </div>

          {/* Step 9: Daily Repayment Monitor */}
          {repayments.length > 0 && (
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <IndianRupee className="w-5 h-5 text-[#00BAF2]" />
                  Step 9: Daily Cash-Flow-Aligned QR Repayment Monitor
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-500 uppercase bg-slate-50">
                    <tr>
                      <th className="py-2 px-3">Due Date</th>
                      <th className="py-2 px-3">Channel</th>
                      <th className="py-2 px-3">Due</th>
                      <th className="py-2 px-3">Paid</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {repayments.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono">{r.due_date}</td>
                        <td className="py-2 px-3">{r.channel}</td>
                        <td className="py-2 px-3 font-semibold">₹{r.amount_due}</td>
                        <td className="py-2 px-3">₹{r.amount_paid}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold ${
                              r.status === "PAID" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          {r.status !== "PAID" && (
                            <button
                              onClick={() => handleSimulateRepay(r.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#00BAF2] text-[#002970] font-semibold hover:bg-sky-400"
                            >
                              Simulate QR Settle
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
