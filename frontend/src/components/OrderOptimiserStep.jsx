import { useEffect, useState } from "react";
import { CheckCircle2, Info, Loader2, RefreshCw, ShieldCheck, Sparkles, Volume2 } from "lucide-react";
import { api } from "../api";

export default function OrderOptimiserStep({
  merchant,
  extraction,
  affordabilityData,
  optimisation,
  setOptimisation,
  onSubmitted,
}) {
  const [fullOptions, setFullOptions] = useState([]);
  const [items, setItems] = useState(extraction.items);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [explainLang, setExplainLang] = useState(merchant.preferred_language === "mr" ? "mr" : "hi");
  const [localExplain, setLocalExplain] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [salesDropPct, setSalesDropPct] = useState(0);

  const handlePlaySoundbox = async () => {
    const text = localExplain?.explanation;
    if (!text) return;
    setSpeaking(true);
    try {
      const res = await api.speakOffer({ text, language: explainLang });
      const audio = new Audio(`data:${res.mime_type};base64,${res.audio_base64}`);
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      await audio.play();
    } catch {
      if ("speechSynthesis" in window) {
        const utt = new SpeechSynthesisUtterance(text);
        utt.lang = explainLang === "mr" ? "mr-IN" : "hi-IN";
        utt.onend = () => setSpeaking(false);
        utt.onerror = () => setSpeaking(false);
        window.speechSynthesis.speak(utt);
      } else {
        setSpeaking(false);
      }
    }
  };

  const { cashflow, affordability } = affordabilityData;

  const fetchExplanation = async (optRes, lang) => {
    if (!optRes) return;
    try {
      const res = await api.explainOffer({
        language: lang,
        original_total: optRes.original_total,
        own_funds: optRes.own_funds,
        optimised_total: optRes.optimised_total,
        optimised_loan: optRes.optimised_loan,
        savings_amount: optRes.savings_amount,
        reduction_pct: optRes.borrowing_reduction_pct,
        tenure_days: affordability.recommended_tenure_days || 45,
      });
      setLocalExplain(res);
    } catch {
      setLocalExplain(null);
    }
  };

  const runOptimisation = async (currentItems) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.optimizeOrder({
        merchant_id: merchant.id,
        supplier_id: extraction.supplier_id,
        invoice_number: extraction.invoice_number,
        own_funds: merchant.cash_in_hand,
        items: currentItems,
        safe_loan_limit: affordability.recommended_safe_loan,
      });
      setOptimisation(res);
      fetchExplanation(res, explainLang);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runOptimisation(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchant.cash_in_hand]);

  const handlePriorityChange = (id, newPriority) => {
    const updated = items.map((it) => (it.id === id ? { ...it, priority: newPriority } : it));
    setItems(updated);
    runOptimisation(updated);
  };

  useEffect(() => {
    let active = true;
    const need = Math.round(Math.max(0,extraction.total_amount-merchant.cash_in_hand)*100);
    setFullOptions([]);
    if (need > 0) api.productOptions({merchant_id:merchant.id,purpose:"inventory",requested_paise:need})
      .then(options => { if (active) setFullOptions(options); }).catch(e => { if(active) setError(e.message); });
    return () => { active=false; };
  },[merchant.id,merchant.cash_in_hand,extraction.total_amount]);

  const handleConfirm = async (tenure) => {
    if (!optimisation) return;
    setSubmitting(true);
    setError("");
    try {
      let confirmed=optimisation;
      if (typeof tenure === "number") {
        confirmed = await api.optimizeOrder({merchant_id:merchant.id,supplier_id:extraction.supplier_id,
          invoice_number:extraction.invoice_number,own_funds:merchant.cash_in_hand,items,tenure_days:tenure});
        if (confirmed.needs_optimisation) throw new Error("Affordability changed. Review the revised order.");
      }
      const res = await api.confirmApplication({
        snapshot_id: confirmed.snapshot_id,
        merchant_id: merchant.id,
        supplier_id: extraction.supplier_id,
        invoice_number: extraction.invoice_number,
        original_total: confirmed.original_total,
        own_funds: confirmed.own_funds,
        requested_loan: confirmed.requested_loan,
        safe_loan_limit: confirmed.safe_loan_limit,
        optimised_total: confirmed.optimised_total,
        optimised_loan: confirmed.optimised_loan,
        savings_amount: confirmed.savings_amount,
        items,
        optimised_items: confirmed.optimised_items,
        anomalies: extraction.anomalies || [],
        explanations: confirmed.explanations,
      });
      onSubmitted(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {fullOptions.length > 0 && <section className="rounded-xl border bg-white p-4 text-sm">
        <h2 className="font-bold">Finance the confirmed order in full</h2>
        {fullOptions.map(o=><div className="mt-2" key={o.tenure_days}>
          {o.tenure_days} days · fee ₹{o.fee} · interest ₹{o.interest} · total ₹{o.total_repayable}
          {o.affordable ? <button disabled={submitting || loading || !optimisation} className="ml-3 underline"
            onClick={()=>handleConfirm(o.tenure_days)}>Confirm full order</button> : <span> · Outside current policy limits</span>}
        </div>)}
      </section>}
      {/* Step 4: Affordability & Cash-Flow Summary */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs text-slate-500 font-semibold uppercase">Avg Daily QR Inflow</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">₹{cashflow.avg_daily_inflow.toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">{cashflow.days_analyzed} days consented</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs text-slate-500 font-semibold uppercase">Net Monthly Surplus</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">₹{cashflow.net_monthly_surplus.toLocaleString()}</p>
          <p className="text-xs text-slate-500 mt-1">After ₹{cashflow.stated_obligations.toLocaleString()} obligations</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-sky-200 bg-sky-50/30 shadow-sm">
          <p className="text-xs text-[#002970] font-semibold uppercase">AI Safe Loan Limit</p>
          <p className="text-2xl font-bold text-[#002970] mt-1">₹{affordability.recommended_safe_loan.toLocaleString()}</p>
          <p className="text-xs text-slate-600 mt-1">Risk Band: {affordability.risk_band}</p>
        </div>
        {optimisation && (
          <div className="bg-[#002970] text-white p-4 rounded-2xl shadow-sm">
            <p className="text-xs text-blue-200 font-semibold uppercase">Unnecessary Debt Saved</p>
            <p className="text-2xl font-bold text-[#00BAF2] mt-1">₹{optimisation.savings_amount.toLocaleString()}</p>
            <p className="text-xs text-blue-100 mt-1">{optimisation.borrowing_reduction_pct}% less borrowing</p>
          </div>
        )}
      </div>

      {/* Why This Limit Waterfall & Sales-Drop Stress Slider */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Why This Safe Limit? (Cash-Flow Waterfall)
            </p>
            <span className="text-[11px] text-slate-500">CV {cashflow.volatility_cv} • {affordability.recommended_tenure_days}d tenure</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block text-[10px]">Monthly QR Inflow</span>
              <strong className="text-slate-900">₹{Math.round(cashflow.monthly_projected_inflow).toLocaleString()}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block text-[10px]">32% Retention (Haircut)</span>
              <strong className="text-slate-900">₹{Math.round(cashflow.conservative_monthly_inflow).toLocaleString()}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200">
              <span className="text-rose-700 block text-[10px]">− Obligations</span>
              <strong className="text-rose-800">₹{Math.round(cashflow.stated_obligations).toLocaleString()}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <span className="text-emerald-700 block text-[10px]">= Net Surplus/mo</span>
              <strong className="text-emerald-800">₹{Math.round(cashflow.net_monthly_surplus).toLocaleString()}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
              <span className="text-[#002970] block text-[10px]">80% Cap → Safe Limit</span>
              <strong className="text-[#002970]">₹{affordability.recommended_safe_loan.toLocaleString()}</strong>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-slate-600">What If Sales Drop?</span>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">-{salesDropPct}% QR</span>
          </div>
          <input
            type="range"
            min={0}
            max={40}
            step={5}
            value={salesDropPct}
            onChange={(e) => setSalesDropPct(Number(e.target.value))}
            className="w-full accent-[#002970] cursor-pointer"
          />
          <div className="flex justify-between text-xs text-slate-600">
            <span>Projected Daily QR: <strong>₹{Math.round(cashflow.avg_daily_inflow * (1 - salesDropPct / 100)).toLocaleString()}</strong></span>
            <span>
              Daily Auto-Deduct ({affordability.projected_daily_deduction_pct}%):{" "}
              <strong className="text-[#002970]">
                ₹{Math.round(cashflow.avg_daily_inflow * (1 - salesDropPct / 100) * (affordability.projected_daily_deduction_pct / 100)).toLocaleString()}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Step 5 & 6: Safe Order Optimisation */}
      {loading && !optimisation ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-slate-200">
          <Loader2 className="w-8 h-8 animate-spin text-[#00BAF2] mx-auto" />
          <p className="text-sm text-slate-600 mt-2">Running Constrained Safe Order Optimiser...</p>
        </div>
      ) : (
        optimisation && (
          <div className="grid lg:grid-cols-3 gap-6">
            {/* Left: Visual Comparison & Item Table */}
            <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[#00BAF2]" />
                    Safe Order Optimisation (Merchant Stays in Control)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Adjust item priorities below — StockBridge AI rebuilds the order within your safe budget in real time.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runOptimisation(items)}
                  disabled={loading}
                  className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                  Re-optimise
                </button>
              </div>

              {/* Visual Bar Comparison */}
              <div className="space-y-2.5 bg-slate-50 p-4 rounded-xl">
                {optimisation.optimised_items.map((it) => {
                  const maxVal = Math.max(...optimisation.optimised_items.map((x) => x.original_total), 1);
                  const origPct = Math.round((it.original_total / maxVal) * 100);
                  const optPct = Math.round((it.optimised_total / maxVal) * 100);
                  return (
                    <div key={it.id} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium text-slate-700">
                        <span>{it.name}</span>
                        <span>
                          ₹{it.original_total.toLocaleString()} →{" "}
                          <strong className="text-[#002970]">₹{it.optimised_total.toLocaleString()}</strong>
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div className="h-full bg-slate-400 rounded-full" style={{ width: `${origPct}%` }} />
                        </div>
                        <div className="h-2 bg-sky-100 rounded-full overflow-hidden">
                          <div className="h-full bg-[#00BAF2] rounded-full transition-all" style={{ width: `${optPct}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="flex items-center gap-4 pt-1 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" /> Original Order (₹{optimisation.original_total.toLocaleString()})
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#00BAF2] inline-block" /> Optimised Order (₹{optimisation.optimised_total.toLocaleString()})
                  </span>
                </div>
              </div>

              {/* Priority Control Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-slate-500 uppercase bg-slate-50">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">Merchant Priority</th>
                      <th className="py-2 px-3">Qty</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3 text-right">Optimised ₹</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {optimisation.optimised_items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{it.name}</td>
                        <td className="py-2.5 px-3">
                          <select
                            value={items.find((x) => x.id === it.id)?.priority || it.priority}
                            onChange={(e) => handlePriorityChange(it.id, e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium bg-white"
                          >
                            <option value="essential">Essential (Highest)</option>
                            <option value="high_margin">High Margin</option>
                            <option value="festival">Festival</option>
                            <option value="optional">Optional</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {it.original_qty} → <strong>{it.optimised_qty}</strong>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                              it.action === "kept"
                                ? "bg-emerald-50 text-emerald-700"
                                : it.action === "reduced"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {it.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">₹{it.optimised_total.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right: Explainability & Merchant Confirmation */}
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-[#002970]">
                  <Info className="w-5 h-5" />
                  <h3 className="font-bold text-base">AI Explainability & Plan</h3>
                </div>

                <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Optimised Order Value</span>
                    <span className="font-bold">₹{optimisation.optimised_total.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Own Funds Applied</span>
                    <span className="font-semibold text-emerald-700">- ₹{optimisation.own_funds.toLocaleString()}</span>
                  </div>
                  <div className="border-t border-slate-200 pt-2 flex justify-between">
                    <span className="font-bold text-[#002970]">Safe Loan Requested</span>
                    <span className="font-bold text-[#002970]">₹{optimisation.optimised_loan.toLocaleString()}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Plain-Language Reasons</p>
                  <ul className="space-y-2">
                    {optimisation.explanations.map((exp, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                        <ShieldCheck className="w-4 h-4 text-[#00BAF2] shrink-0 mt-0.5" />
                        <span>{exp}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Grounded Hindi / Marathi Offer Explanation */}
                <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#002970]">
                      Merchant Language Summary
                    </span>
                    <div className="flex gap-1">
                      {[
                        { id: "hi", label: "हिंदी" },
                        { id: "mr", label: "मराठी" },
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => {
                            setExplainLang(l.id);
                            fetchExplanation(optimisation, l.id);
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            explainLang === l.id ? "bg-[#002970] !text-white" : "bg-white text-slate-700 border border-slate-200"
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">
                    {localExplain?.explanation || "Loading localized summary..."}
                  </p>
                  {localExplain?.explanation && (
                    <button
                      type="button"
                      onClick={handlePlaySoundbox}
                      disabled={speaking}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#002970] !text-white text-[11px] font-semibold hover:bg-blue-900 transition disabled:opacity-60"
                    >
                      <Volume2 className={`w-3.5 h-3.5 ${speaking ? "animate-pulse" : ""}`} />
                      {speaking ? "Playing Soundbox..." : "Play Soundbox Audio"}
                    </button>
                  )}
                </div>

                {/* RBI Digital Lending Compliance & Cooling-Off Disclosure */}
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 space-y-1">
                  <p className="font-bold text-slate-800">RBI KFS &amp; Compliance Notice</p>
                  <p>• Final credit decision, KFS issuance &amp; APR rest with FinBridge Capital Ltd. (Regulated NBFC).</p>
                  <p>• Cooling-off / look-up period applies per NBFC Board policy; simulated supplier payout is held in UPI escrow during look-up.</p>
                  <p>• Grievance Officer: grievance@finbridge-demo.in</p>
                </div>
              </div>

              {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

              <button
                type="button"
                onClick={handleConfirm}
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#002970] text-white font-bold hover:bg-blue-900 transition shadow-sm disabled:opacity-60"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Confirm &amp; Unlock Instant KFS Terms →
              </button>
            </div>
          </div>
        )
      )}
    </div>
  );
}
