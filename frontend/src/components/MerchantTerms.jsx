import { useState, useEffect } from "react";
import { api } from "../api";

export default function MerchantTerms({ applicationId }) {
  const [application, setApplication] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try { setApplication(await api.getApplication(applicationId)); setError(""); }
    catch (err) { setError(err.message); }
  }
  useEffect(() => { refresh(); }, [applicationId]);
  async function accept() {
    setBusy(true);
    try { await api.acceptTerms(applicationId); await refresh(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  const terms = application?.kfs;
  return <section className="p-5 border rounded-xl bg-slate-50 space-y-3 text-sm">
    <p className="font-bold">Simulated lender review — {application?.status || "Loading"}</p>
    <button onClick={refresh} className="underline">Refresh lender decision</button>
    {terms && <div>
      <p>Illustrative KFS — simulated lender</p>
      <p>Principal ₹{terms.sanctioned_amount.toLocaleString()} over {terms.tenure_days} days</p>
      <p>Interest ₹{terms.total_interest.toLocaleString()} and financed fee ₹{terms.processing_fee.toLocaleString()}</p>
      <p>Total payable ₹{terms.total_repayable.toLocaleString()} · Effective annualised cost {terms.apr_effective_pct}%</p>
    </div>}
    {application?.status === "APPROVED_PENDING_ACCEPTANCE" && <button disabled={busy} onClick={accept} className="bg-blue-900 text-white rounded-lg px-4 py-2">Accept these terms and release simulated supplier payout</button>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </section>;
}
