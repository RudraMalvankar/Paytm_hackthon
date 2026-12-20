import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Search, XCircle } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function LenderDashboard() {
  const [apps, setApps] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [selectedApp, setSelectedApp] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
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
      <div role="status" className="space-y-6 animate-pulse">
        <div className="sb-surface p-6 h-24 bg-slate-100" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="sb-surface p-4 h-20 bg-slate-100" />
          ))}
        </div>
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 sb-surface h-80 bg-slate-100" />
          <div className="lg:col-span-8 sb-surface h-80 bg-slate-100" />
        </div>
      </div>
    );
  }

  const totalExposure = apps.reduce((s, a) => s + (Number(a.optimised_loan) || 0), 0);
  const flaggedCount = apps.filter((a) => (a.anomalies || []).length > 0).length;
  const activeCount = apps.filter((a) => ["SIMULATED_DISBURSED", "DISBURSED", "REPAYING"].includes(a.status)).length;

  const filteredApps = apps.filter((app) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (app.id || "").toLowerCase().includes(q) ||
      (app.business_name || "").toLowerCase().includes(q) ||
      (app.merchant_name || "").toLowerCase().includes(q) ||
      (app.invoice_number || "").toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (statusFilter === "pending") return ["PENDING_LENDER_REVIEW", "APPROVED_PENDING_ACCEPTANCE"].includes(app.status);
    if (statusFilter === "flagged") return (app.anomalies || []).length > 0;
    if (statusFilter === "disbursed") return ["SIMULATED_DISBURSED", "DISBURSED", "REPAYING", "CLOSED"].includes(app.status);
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="sb-surface p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-[28px] font-bold text-ink">Lender credit queue</h2>
          <p className="text-xs sm:text-sm text-slatebrand">
            Simulated NBFC review — {apps.length} application(s) · {payouts.length} payout(s)
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="sb-btn-secondary px-4 text-xs font-semibold min-h-[38px]"
        >
          Refresh queue
        </button>
      </div>

      {/* Portfolio Analytics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sb-surface p-4">
          <p className="text-[11px] uppercase tracking-wider text-slatebrand font-semibold">Total Applications</p>
          <p className="text-2xl font-bold text-ink tabular-nums mt-1">{apps.length}</p>
        </div>
        <div className="sb-surface p-4">
          <p className="text-[11px] uppercase tracking-wider text-slatebrand font-semibold">Book Exposure</p>
          <p className="text-2xl font-bold text-ink tabular-nums mt-1">{formatINR(totalExposure)}</p>
        </div>
        <div className="sb-surface p-4">
          <p className="text-[11px] uppercase tracking-wider text-slatebrand font-semibold">Active / Repaying</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{activeCount}</p>
        </div>
        <div className="sb-surface p-4">
          <p className="text-[11px] uppercase tracking-wider text-slatebrand font-semibold">Flagged Risk / Fraud</p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{flaggedCount}</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left Queue */}
        <div className="lg:col-span-4 space-y-6">
          <section aria-label="Applications queue" className="sb-surface overflow-hidden">
            <div className="p-3.5 bg-paper border-b border-rule space-y-2.5">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider font-semibold text-slatebrand">
                <span>Applications ({filteredApps.length})</span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slatebrand absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search merchant, store, or ID..."
                  className="sb-input w-full pl-8 pr-3 min-h-[36px] text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "all", label: "All" },
                  { id: "pending", label: "Pending" },
                  { id: "flagged", label: "Flagged" },
                  { id: "disbursed", label: "Disbursed" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                      statusFilter === f.id
                        ? "bg-ink text-white"
                        : "bg-white border border-rule text-slatebrand hover:text-ink"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="divide-y divide-rule">
              {filteredApps.length === 0 ? (
                <p className="p-4 text-xs text-slatebrand">No matching applications found.</p>
              ) : (
                filteredApps.map((app) => {
                  const selected = selectedApp?.id === app.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleSelectApp(app)}
                      className={`w-full text-left px-4 py-3.5 transition ${
                        selected ? "bg-mint/60 border-l-4 border-l-ink" : "hover:bg-paper"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-ink">{app.id}</span>
                        <span className="uppercase tracking-wider text-slatebrand font-medium">
                          {app.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-ink mt-1 truncate">
                        {app.business_name}
                      </p>
                      <div className="flex justify-between gap-2 text-xs text-slatebrand mt-1 tabular-nums">
                        <span>{formatINR(app.optimised_loan)}</span>
                        <span>Saved {formatINR(app.savings_amount)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          <section aria-label="Recent payouts" className="sb-surface overflow-hidden">
            <div className="px-4 py-3 bg-paper border-b border-rule text-xs uppercase tracking-wider font-medium text-slatebrand">
              Simulated payouts ({payouts.length})
            </div>
            <div className="divide-y divide-rule text-xs">
              {payouts.length === 0 ? (
                <p className="p-4 text-slatebrand">No simulated payouts recorded.</p>
              ) : (
                payouts.map((p) => (
                  <div key={p.id} className="px-4 py-3 space-y-0.5">
                    <div className="flex justify-between gap-2 font-medium text-ink">
                      <span className="truncate">
                        {p.beneficiary_type === "merchant" ? "Business expense" : p.supplier_name}
                      </span>
                      <span className="tabular-nums shrink-0">{formatINR(p.amount)}</span>
                    </div>
                    <div className="flex justify-between gap-2 text-[11px] text-slatebrand">
                      <span className="truncate">{p.utr_reference}</span>
                      <span>{p.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Right Detail Panel */}
        {selectedApp && (
          <div className="lg:col-span-8 space-y-6 min-w-0">
            <section className="sb-surface p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-ink pb-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <h3 className="text-xl font-semibold text-ink">{selectedApp.business_name}</h3>
                  <p className="text-xs text-slatebrand">
                    {selectedApp.merchant_name} · KYC: {selectedApp.kyc_status.replace(/_/g, " ")}
                  </p>
                  <p className="text-xs text-slatebrand">
                    {selectedApp.product_type === "business_expense"
                      ? `${selectedApp.purpose} · ${selectedApp.requested_tenure} days · ${selectedApp.evidence}`
                      : `Invoice ${selectedApp.invoice_number} · ${selectedApp.supplier_name} (${selectedApp.supplier_upi})`}
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-xs uppercase tracking-wider text-slatebrand">Loan request</p>
                  <p className="text-[28px] font-semibold text-ink tabular-nums leading-tight">
                    {formatINR(selectedApp.optimised_loan)}
                  </p>
                  <p className="text-xs text-slatebrand tabular-nums">
                    From {formatINR(selectedApp.requested_loan)} (saved {formatINR(selectedApp.savings_amount)})
                  </p>
                </div>
              </div>

              {/* Anomaly Signals */}
              <div className={selectedApp.anomalies?.length > 0 ? "sb-alert p-4 space-y-1.5" : "p-4 bg-paper border border-rule rounded-[4px]"}>
                <p className="text-xs uppercase tracking-wider font-semibold text-ink">
                  Anomaly signals ({selectedApp.anomalies?.length || 0})
                </p>
                {selectedApp.anomalies?.length > 0 ? (
                  selectedApp.anomalies.map((a, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-ink">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        [{a.code} · {a.severity.toUpperCase()}] {a.message}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slatebrand mt-1">
                    No duplicate invoices, unverified suppliers, or concentration anomalies detected.
                  </p>
                )}
              </div>

              {/* Underwriting Notes */}
              <div className="bg-paper border border-rule rounded-[4px] p-4 space-y-1.5">
                <p className="text-xs uppercase tracking-wider font-semibold text-slatebrand">
                  Underwriting summary
                </p>
                {reasoning && <p className="text-sm font-medium text-ink">{reasoning}</p>}
                {selectedApp.explanations.map((ex, i) => (
                  <p key={i} className="text-xs text-slatebrand leading-relaxed">
                    — {ex}
                  </p>
                ))}
              </div>

              {/* Submitted Bill / Order Line Items & Document Checklist */}
              <div className="grid sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8 border border-rule rounded-[4px] overflow-hidden">
                  <div className="px-3.5 py-2 bg-paper border-b border-rule text-xs uppercase tracking-wider font-semibold text-slatebrand">
                    Supplier bill / order items ({selectedApp.invoice_number || "N/A"})
                  </div>
                  {(selectedApp.optimised_items || selectedApp.items || []).length > 0 ? (
                    <table className="w-full text-xs text-left">
                      <thead className="bg-surface border-b border-rule text-slatebrand">
                        <tr>
                          <th className="py-2 px-3.5 font-medium">Item</th>
                          <th className="py-2 px-2 font-medium text-right">Qty</th>
                          <th className="py-2 px-3.5 font-medium text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {(selectedApp.optimised_items || selectedApp.items || []).map((it, idx) => (
                          <tr key={it.id || idx}>
                            <td className="py-2 px-3.5 font-medium text-ink">{it.name}</td>
                            <td className="py-2 px-2 text-right tabular-nums text-slatebrand">
                              {it.optimised_qty ?? it.qty ?? "—"}
                            </td>
                            <td className="py-2 px-3.5 text-right tabular-nums font-medium text-ink">
                              {formatINR(it.optimised_total ?? it.total ?? 0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="p-3.5 text-xs text-slatebrand">
                      {selectedApp.evidence || "Non-inventory business expense request (no supplier bill required)."}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-4 bg-paper border border-rule rounded-[4px] p-3.5 space-y-2 text-xs">
                  <p className="uppercase tracking-wider font-semibold text-slatebrand">
                    Documents (&lt; ₹50k)
                  </p>
                  <ul className="space-y-1.5 text-ink">
                    <li>✓ PAN &amp; Aadhaar e-KYC ({selectedApp.kyc_status === "VERIFIED" ? "OK" : "Pending"})</li>
                    <li>✓ Settlement bank linked</li>
                    <li>✓ 60-day QR consent active</li>
                    <li>✓ {selectedApp.invoice_number ? `Bill ${selectedApp.invoice_number}` : "Expense note attached"}</li>
                  </ul>
                </div>
              </div>

              {/* Decision Controls */}
              {selectedApp.status === "PENDING_LENDER_REVIEW" && (
                <div className="border-t border-rule pt-5 space-y-4">
                  <h4 className="text-sm font-semibold text-ink">Credit decision</h4>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="adjust-loan" className="text-[11px] uppercase tracking-wider text-slatebrand">
                        Adjusted amount (₹)
                      </label>
                      <input
                        id="adjust-loan"
                        type="number"
                        value={adjustAmount}
                        onChange={(e) => setAdjustAmount(e.target.value)}
                        className="sb-input w-full px-3 text-sm tabular-nums text-right"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="decision-tenure" className="text-[11px] uppercase tracking-wider text-slatebrand">
                        Tenure
                      </label>
                      <select
                        id="decision-tenure"
                        value={tenureDays}
                        onChange={(e) => setTenureDays(e.target.value)}
                        className="sb-input w-full px-3 text-sm"
                      >
                        <option value="">Auto safe tenure</option>
                        <option value="30">30 days</option>
                        <option value="45">45 days</option>
                        <option value="60">60 days</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="policy-notes" className="text-[11px] uppercase tracking-wider text-slatebrand">
                        Notes (optional)
                      </label>
                      <input
                        id="policy-notes"
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="sb-input w-full px-3 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleDecision("APPROVE")}
                      disabled={acting}
                      className="sb-btn-primary px-5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      Approve terms
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision("ADJUST")}
                      disabled={acting || !adjustAmount}
                      className="sb-btn-secondary px-5 text-xs font-semibold"
                    >
                      Adjust &amp; approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision("REJECT")}
                      disabled={acting}
                      className="sb-btn-secondary px-5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                </div>
              )}

              {/* KFS Summary */}
              {selectedApp.kfs && (
                <div className="sb-summary p-5 space-y-3">
                  <p className="text-xs uppercase tracking-wider text-slatebrand font-semibold">
                    Key Facts Statement — {selectedApp.kfs.lender_name}
                  </p>
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <dt className="text-slatebrand">Sanctioned</dt>
                      <dd className="text-sm font-semibold text-ink tabular-nums">
                        {formatINR(selectedApp.kfs.sanctioned_amount)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slatebrand">Tenure / rate</dt>
                      <dd className="text-sm font-semibold text-ink tabular-nums">
                        {selectedApp.kfs.tenure_days}d @ {selectedApp.kfs.interest_rate_annual_pct}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slatebrand">Total repayable</dt>
                      <dd className="text-sm font-semibold text-ink tabular-nums">
                        {formatINR(selectedApp.kfs.total_repayable)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slatebrand">Sales-linked deduction</dt>
                      <dd className="font-semibold text-ink tabular-nums">
                        {selectedApp.kfs.daily_qr_deduction_pct
                          ? `${selectedApp.kfs.daily_qr_deduction_pct}% (~${formatINR(selectedApp.kfs.avg_daily_qr_deduction)}/d)`
                          : `${formatINR(selectedApp.kfs.daily_qr_deduction)}/d`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slatebrand">Effective / nominal APR</dt>
                      <dd className="font-semibold text-ink tabular-nums">
                        {selectedApp.kfs.apr_effective_pct ?? selectedApp.kfs.apr_pct}%
                        {selectedApp.kfs.apr_nominal_pct ? ` / ${selectedApp.kfs.apr_nominal_pct}%` : ""}
                      </dd>
                    </div>
                  </dl>
                  {selectedApp.kfs.cooling_off_policy && (
                    <p className="text-[11px] text-slatebrand pt-1">{selectedApp.kfs.cooling_off_policy}</p>
                  )}
                </div>
              )}
            </section>

            {/* Repayment Monitor */}
            {repayments.length > 0 && (
              <section aria-label="Repayment monitor" className="sb-surface overflow-hidden">
                <div className="px-5 py-4 border-b border-rule">
                  <h3 className="text-base font-semibold text-ink">Repayment schedule</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-paper border-b border-rule uppercase tracking-wider text-slatebrand">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Due date</th>
                        <th className="py-2.5 px-3 font-medium">Channel</th>
                        <th className="py-2.5 px-3 font-medium text-right">Due</th>
                        <th className="py-2.5 px-3 font-medium text-right">Paid</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {repayments.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 px-4 tabular-nums text-ink">{r.due_date}</td>
                          <td className="py-2.5 px-3 text-slatebrand">{r.channel}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium text-ink">
                            {formatINR(r.amount_due)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slatebrand">
                            {formatINR(r.amount_paid)}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-ink">{r.status}</td>
                          <td className="py-2.5 px-4 text-right">
                            {r.status !== "PAID" && (
                              <button
                                type="button"
                                onClick={() => handleSimulateRepay(r.id)}
                                className="underline font-semibold text-ink hover:text-slatebrand"
                              >
                                Simulate settle
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
