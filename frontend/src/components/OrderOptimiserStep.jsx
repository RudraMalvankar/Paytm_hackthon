import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Volume2 } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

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
  const [bufferDays, setBufferDays] = useState(7);
  const [riskOffer, setRiskOffer] = useState(null);
  const [riskLoading, setRiskLoading] = useState(false);

  const firstDueDate = new Date(Date.now() + bufferDays * 86400000).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const { cashflow, affordability } = affordabilityData;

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
    const need = Math.round(Math.max(0, extraction.total_amount - merchant.cash_in_hand) * 100);
    setFullOptions([]);
    if (need > 0) {
      api
        .productOptions({ merchant_id: merchant.id, purpose: "inventory", requested_paise: need })
        .then((options) => {
          if (active) setFullOptions(options);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    }
    return () => {
      active = false;
    };
  }, [merchant.id, merchant.cash_in_hand, extraction.total_amount]);

  const handleConfirm = async (tenure) => {
    if (!optimisation) return;
    setSubmitting(true);
    setError("");
    try {
      let confirmed = optimisation;
      if (typeof tenure === "number") {
        confirmed = await api.optimizeOrder({
          merchant_id: merchant.id,
          supplier_id: extraction.supplier_id,
          invoice_number: extraction.invoice_number,
          own_funds: merchant.cash_in_hand,
          items,
          tenure_days: tenure,
        });
        if (confirmed.needs_optimisation) {
          throw new Error("Affordability changed. Review the revised order.");
        }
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

  const projectedDailyQr = Math.round(cashflow.avg_daily_inflow * (1 - salesDropPct / 100));
  const projectedDailyDeduct = Math.round(projectedDailyQr * (affordability.projected_daily_deduction_pct / 100));

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="sb-surface p-5 sm:p-6 space-y-1">
        <h2 className="text-2xl sm:text-[28px] font-bold text-ink leading-tight">
          Review your purchase
        </h2>
        <p className="text-xs sm:text-sm text-slatebrand">
          {extraction.supplier_name} · Invoice <span className="font-mono font-semibold text-ink">{extraction.invoice_number}</span> · {cashflow.days_analyzed} days QR history
          · Risk band: <span className="font-semibold text-ink">{affordability.risk_band}</span>
        </p>
      </div>

      {loading && !optimisation ? (
        <div role="status" className="sb-surface p-10 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-ink mx-auto" aria-hidden="true" />
          <p className="text-sm text-slatebrand">Calculating order within safe budget...</p>
        </div>
      ) : (
        optimisation && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 2/3: Order Table + Cash-Flow Basis + Scenario + Language */}
            <div className="lg:col-span-8 space-y-6 min-w-0">
              {/* Order Ledger Table */}
              <section aria-label="Order table" className="sb-surface overflow-hidden">
                <div className="px-5 py-4 border-b border-rule flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-ink">Order table</h3>
                    <p className="text-xs text-slatebrand">
                      Change priority per item to recalculate quantities within your safe limit.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => runOptimisation(items)}
                    disabled={loading}
                    className="sb-btn-secondary px-3.5 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
                    Recalculate
                  </button>
                </div>

                {/* Desktop Ledger Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                      <tr>
                        <th className="py-3 px-5 font-medium">Product</th>
                        <th className="py-3 px-3 font-medium">Priority</th>
                        <th className="py-3 px-3 font-medium text-right">Original</th>
                        <th className="py-3 px-3 font-medium text-right">Revised</th>
                        <th className="py-3 px-5 font-medium text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {optimisation.optimised_items.map((it) => {
                        const statusLabel =
                          it.action === "kept"
                            ? "Kept"
                            : it.action === "reduced"
                            ? "Reduced"
                            : "Deferred";
                        return (
                          <tr
                            key={it.id}
                            className={it.action === "kept" ? "bg-surface" : "bg-paper"}
                          >
                            <td className="py-3.5 px-5 min-w-[200px]">
                              <div className="font-semibold text-ink">{it.name}</div>
                              <div className="text-xs text-slatebrand mt-0.5">
                                {statusLabel} · {formatINR(it.unit_price)} / unit
                              </div>
                            </td>
                            <td className="py-3.5 px-3">
                              <label htmlFor={`prio-${it.id}`} className="sr-only">
                                Priority for {it.name}
                              </label>
                              <select
                                id={`prio-${it.id}`}
                                value={items.find((x) => x.id === it.id)?.priority || it.priority}
                                onChange={(e) => handlePriorityChange(it.id, e.target.value)}
                                className="sb-input px-2.5 text-xs font-medium min-h-[38px]"
                              >
                                <option value="essential">Essential</option>
                                <option value="high_margin">High margin</option>
                                <option value="festival">Festival</option>
                                <option value="optional">Optional</option>
                              </select>
                            </td>
                            <td className="py-3.5 px-3 text-right tabular-nums text-slatebrand">
                              {it.original_qty}
                            </td>
                            <td className="py-3.5 px-3 text-right tabular-nums font-semibold text-ink">
                              {it.optimised_qty}
                            </td>
                            <td className="py-3.5 px-5 text-right tabular-nums font-semibold text-ink">
                              {formatINR(it.optimised_total)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-ink bg-paper">
                        <td colSpan={2} className="py-4 px-5 text-xs uppercase tracking-wider font-semibold text-ink">
                          Order subtotal
                        </td>
                        <td colSpan={2} className="py-4 px-3 text-right text-xs text-slatebrand tabular-nums">
                          Was {formatINR(optimisation.original_total)}
                        </td>
                        <td className="py-4 px-5 text-right text-base font-semibold text-ink tabular-nums">
                          {formatINR(optimisation.optimised_total)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Item Groups */}
                <div className="md:hidden divide-y divide-rule">
                  {optimisation.optimised_items.map((it) => {
                    const statusLabel =
                      it.action === "kept" ? "Kept" : it.action === "reduced" ? "Reduced" : "Deferred";
                    return (
                      <div key={it.id} className={`p-4 space-y-2.5 ${it.action === "kept" ? "bg-surface" : "bg-paper"}`}>
                        <div className="flex justify-between gap-2">
                          <span className="font-semibold text-ink text-sm">{it.name}</span>
                          <span className="font-semibold text-ink text-sm tabular-nums shrink-0">
                            {formatINR(it.optimised_total)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slatebrand">
                          <span className="tabular-nums">
                            Qty: {it.original_qty} → <strong className="text-ink">{it.optimised_qty}</strong> · {statusLabel}
                          </span>
                          <select
                            aria-label={`Priority for ${it.name}`}
                            value={items.find((x) => x.id === it.id)?.priority || it.priority}
                            onChange={(e) => handlePriorityChange(it.id, e.target.value)}
                            className="sb-input px-2 text-xs min-h-[38px]"
                          >
                            <option value="essential">Essential</option>
                            <option value="high_margin">High margin</option>
                            <option value="festival">Festival</option>
                            <option value="optional">Optional</option>
                          </select>
                        </div>
                      </div>
                    );
                  })}
                  <div className="p-4 bg-paper border-t-2 border-ink flex justify-between items-center">
                    <span className="text-xs uppercase tracking-wider font-semibold text-ink">Order subtotal</span>
                    <span className="text-base font-semibold text-ink tabular-nums">
                      {formatINR(optimisation.optimised_total)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Full Order Tenure Options (when applicable) */}
              {fullOptions.length > 0 && (
                <section aria-label="Full order financing options" className="sb-surface p-5 space-y-3">
                  <h3 className="text-base font-semibold text-ink">
                    Finance confirmed order in full
                  </h3>
                  <div className="divide-y divide-rule text-xs sm:text-sm">
                    {fullOptions.map((o) => (
                      <div key={o.tenure_days} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="tabular-nums text-ink">
                          <strong>{o.tenure_days} days</strong> · fee {formatINR(o.fee)} · interest{" "}
                          {formatINR(o.interest)} · total {formatINR(o.total_repayable)}
                        </span>
                        {o.affordable ? (
                          <button
                            type="button"
                            disabled={submitting || loading || !optimisation}
                            onClick={() => handleConfirm(o.tenure_days)}
                            className="font-semibold underline text-ink hover:text-slatebrand disabled:opacity-50"
                          >
                            Confirm full order
                          </button>
                        ) : (
                          <span className="text-xs text-slatebrand">Outside policy limit</span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Cash-Flow Basis & Sales-Drop Scenario */}
              <div className="grid sm:grid-cols-2 gap-6">
                <section aria-label="Cash-flow basis" className="sb-surface p-5 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-semibold text-ink">Cash-flow basis</h3>
                    <span className="text-xs text-slatebrand">CV {cashflow.volatility_cv}</span>
                  </div>
                  <dl className="divide-y divide-rule text-xs sm:text-sm">
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-slatebrand">Avg daily QR inflow</dt>
                      <dd className="tabular-nums font-medium text-ink">{formatINR(cashflow.avg_daily_inflow)}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-slatebrand">Projected monthly inflow</dt>
                      <dd className="tabular-nums font-medium text-ink">{formatINR(cashflow.monthly_projected_inflow)}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-slatebrand">Conservative retention</dt>
                      <dd className="tabular-nums font-medium text-ink">{formatINR(cashflow.conservative_monthly_inflow)}</dd>
                    </div>
                    <div className="py-2 flex justify-between gap-2">
                      <dt className="text-slatebrand">Less obligations</dt>
                      <dd className="tabular-nums font-medium text-ink">− {formatINR(cashflow.stated_obligations)}</dd>
                    </div>
                    <div className="pt-2.5 flex justify-between gap-2 border-t-2 border-ink">
                      <dt className="font-semibold text-ink">Net monthly surplus</dt>
                      <dd className="tabular-nums font-semibold text-ink">{formatINR(cashflow.net_monthly_surplus)}</dd>
                    </div>
                  </dl>
                </section>

                <section aria-label="Sales-drop scenario" className="sb-surface p-5 space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-base font-semibold text-ink">Sales-drop scenario</h3>
                    <span className="text-xs font-semibold text-ink tabular-nums">−{salesDropPct}% QR</span>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="sales-drop-slider" className="text-xs text-slatebrand block">
                      Simulate lower daily QR inflows (scenario only)
                    </label>
                    <input
                      id="sales-drop-slider"
                      type="range"
                      min={0}
                      max={40}
                      step={5}
                      value={salesDropPct}
                      onChange={(e) => setSalesDropPct(Number(e.target.value))}
                      className="w-full accent-ink cursor-pointer"
                    />
                  </div>
                  <dl className="space-y-2 text-xs sm:text-sm border-t border-rule pt-3">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slatebrand">Scenario daily QR</dt>
                      <dd className="tabular-nums font-medium text-ink">{formatINR(projectedDailyQr)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slatebrand">
                        Auto-deduct ({affordability.projected_daily_deduction_pct}%)
                      </dt>
                      <dd className="tabular-nums font-semibold text-ink">{formatINR(projectedDailyDeduct)} / day</dd>
                    </div>
                  </dl>
                </section>
              </div>

              {/* Language Summary & Audio */}
              <section aria-label="Language summary" className="sb-surface p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-ink">Merchant language summary</h3>
                  <div className="flex gap-1.5">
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
                        className={`px-3 py-1.5 rounded-[4px] text-xs font-semibold border min-h-[36px] ${
                          explainLang === l.id
                            ? "bg-ink text-surface border-ink"
                            : "bg-surface text-ink border-slatebrand hover:bg-paper"
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-sm text-ink leading-relaxed" aria-live="polite">
                  {localExplain?.explanation || "Loading localised summary..."}
                </p>
                {localExplain?.explanation && (
                  <button
                    type="button"
                    onClick={handlePlaySoundbox}
                    disabled={speaking}
                    className="sb-btn-secondary px-4 text-xs font-semibold inline-flex items-center gap-2"
                  >
                    <Volume2 className={`w-4 h-4 ${speaking ? "animate-pulse" : ""}`} aria-hidden="true" />
                    {speaking ? "Playing audio..." : "Play audio summary"}
                  </button>
                )}
              </section>
            </div>

            {/* Right 1/3: Mint Financing Summary */}
            <aside className="lg:col-span-4">
              {(() => {
                const tenure = affordability.recommended_tenure_days || 45;
                const matchedOpt =
                  optimisation.savings_amount === 0
                    ? fullOptions.find((o) => o.tenure_days === tenure)
                    : null;
                const principal = Number(optimisation.optimised_loan) || 0;
                const estFee = matchedOpt
                  ? Number(matchedOpt.fee)
                  : Math.round(principal * 0.01);
                const estInterest = matchedOpt
                  ? Number(matchedOpt.interest)
                  : Math.round((principal * 0.18 * tenure) / 365);
                const estTotalRepayable = matchedOpt
                  ? Number(matchedOpt.total_repayable)
                  : principal + estFee + estInterest;

                return (
                  <div className="sb-summary p-5 space-y-3.5">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
                        Financing summary
                      </p>
                      <p className="text-[32px] font-semibold leading-tight text-ink tabular-nums mt-0.5">
                        {formatINR(optimisation.optimised_loan)}
                      </p>
                      <p className="text-xs text-slatebrand">
                        {tenure} days tenure · Safe limit {formatINR(affordability.recommended_safe_loan)}
                      </p>
                    </div>

                    <dl className="space-y-1.5 text-xs border-t border-ink/20 pt-3">
                      <div className="flex justify-between gap-2">
                        <dt className="text-slatebrand">Order total</dt>
                        <dd className="tabular-nums font-medium text-ink">{formatINR(optimisation.optimised_total)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slatebrand">Your contribution</dt>
                        <dd className="tabular-nums font-medium text-ink">− {formatINR(optimisation.own_funds)}</dd>
                      </div>
                      {optimisation.savings_amount > 0 && (
                        <div className="flex justify-between gap-2">
                          <dt className="text-slatebrand">Borrowing avoided</dt>
                          <dd className="tabular-nums font-medium text-ink">
                            {formatINR(optimisation.savings_amount)} ({optimisation.borrowing_reduction_pct}%)
                          </dd>
                        </div>
                      )}
                      <div className="flex justify-between gap-2 border-t border-ink/20 pt-1.5">
                        <dt className="text-slatebrand">Est. fee (1%)</dt>
                        <dd className="tabular-nums font-medium text-ink">{formatINR(estFee)}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-slatebrand">Est. interest (18% p.a.)</dt>
                        <dd className="tabular-nums font-medium text-ink">{formatINR(estInterest)}</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-t-2 border-ink pt-2 text-sm">
                        <dt className="font-semibold text-ink">Total repayable</dt>
                        <dd className="tabular-nums font-semibold text-ink">{formatINR(estTotalRepayable)}</dd>
                      </div>
                    </dl>

                    <div className="space-y-1.5 border-t border-ink/20 pt-3 text-xs">
                      <p className="text-[11px] uppercase tracking-wider text-slatebrand font-medium">
                        Repayment start buffer
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[
                          { d: 7, label: "7d (Stock)" },
                          { d: 14, label: "14d (Festival)" },
                        ].map((opt) => (
                          <button
                            key={opt.d}
                            type="button"
                            onClick={() => setBufferDays(opt.d)}
                            className={`px-2 py-1.5 rounded-[4px] border text-[11px] font-semibold min-h-[34px] ${
                              bufferDays === opt.d
                                ? "bg-ink text-surface border-ink"
                                : "bg-surface text-ink border-slatebrand hover:bg-paper"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-slatebrand text-[11px]">
                        First payment due: <strong className="text-ink">{firstDueDate}</strong>
                      </p>
                    </div>

                    {error && (
                      <p role="alert" className="sb-alert p-2.5 text-xs font-medium">
                        {error}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => handleConfirm()}
                      disabled={submitting || loading}
                      className="sb-btn-primary w-full text-sm font-semibold inline-flex items-center justify-center gap-2"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                      {submitting ? "Submitting..." : "Submit for review"}
                    </button>

                    <p className="text-[11px] text-slatebrand leading-snug">
                      3-day RBI cooling-off exit without penalty. Indicative terms; final KFS issued by FinBridge Capital Ltd. (Simulated).
                    </p>
                  </div>
                );
              })()}

              {optimisation.savings_amount > 0 && (
                <div className="sb-surface p-4 space-y-2.5 text-xs border-l-4 border-l-bluebrand">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-ink">Need all {formatINR(optimisation.original_total)} of stock?</p>
                    <span className="px-2 py-0.5 rounded-full bg-mint text-ink font-semibold text-[10px]">
                      2-Tranche Plan
                    </span>
                  </div>
                  <p className="text-slatebrand leading-relaxed">
                    Instead of risking a cash crunch, StockBridge splits your{" "}
                    <strong className="text-ink">{formatINR(optimisation.savings_amount)}</strong> gap so you don&apos;t lose sales:
                  </p>
                  <ul className="space-y-1.5 text-slate-700">
                    <li className="border-t border-rule pt-1.5">
                      <strong>1. Today (Tranche 1):</strong> Ship essentials ({formatINR(optimisation.optimised_total)}) paid directly to supplier.
                    </li>
                    <li className="border-t border-rule pt-1.5">
                      <strong>2. Day 7 Auto-Unlock (Tranche 2):</strong> As festival QR sales settle, unlock{" "}
                      <strong>{formatINR(optimisation.savings_amount)}</strong> for deferred items without re-applying.
                    </li>
                    <li className="border-t border-rule pt-1.5">
                      <strong>3. Or Add Cash / Supplier Khata:</strong> Cover the gap via own UPI or 7-day wholesaler credit.
                    </li>
                  </ul>

                  <div className="pt-2 border-t border-rule space-y-2">
                    <button
                      type="button"
                      disabled={riskLoading}
                      onClick={async () => {
                        setRiskLoading(true);
                        setError("");
                        try {
                          await api.recordConsent({
                            merchant_id: merchant.id,
                            scope: "PAYTM_UPI_QR_HISTORY_180D",
                            granted: true,
                          });
                          const tenure = affordability.recommended_tenure_days || 60;
                          const safeTenure = [30, 45, 60].includes(tenure) ? tenure : 60;
                          const res = await api.getRiskTieredOffer({
                            merchant_id: merchant.id,
                            total_need_paise: Math.round(optimisation.original_total * 100),
                            own_funds_paise: Math.round(optimisation.own_funds * 100),
                            purpose: "inventory",
                            tenure_days: safeTenure,
                          });
                          setRiskOffer(res);
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setRiskLoading(false);
                        }
                      }}
                      className="sb-btn-secondary w-full text-xs min-h-[36px]"
                    >
                      {riskLoading ? "Checking 180-day QR history..." : "Check 6-month risk add-on (+up to ₹15k)"}
                    </button>

                    {riskOffer && (
                      <div className="p-2.5 rounded-lg bg-paper border border-rule text-[11px] space-y-1">
                        {riskOffer.risk_tier === "INSUFFICIENT_DATA" ? (
                          <p className="text-slatebrand">
                            <strong className="text-ink">Insufficient 6-month history:</strong>{" "}
                            {riskOffer.observed_days}/{riskOffer.required_days} QR days observed. Keep settling on Paytm QR to unlock the higher tier.
                          </p>
                        ) : riskOffer.additional_amount_max_paise > 0 ? (
                          <p className="text-emerald-800">
                            <strong>{riskOffer.risk_tier} risk tier ({riskOffer.annual_rate_pct}% p.a.):</strong>{" "}
                            Eligible for up to{" "}
                            <strong className="tabular-nums">
                              +{formatINR(riskOffer.additional_amount_max_paise / 100)}
                            </strong>{" "}
                            add-on (max total{" "}
                            <strong className="tabular-nums">
                              {formatINR(riskOffer.max_total_loan_paise / 100)}
                            </strong>
                            ).
                          </p>
                        ) : (
                          <p className="text-slatebrand">
                            <strong className="text-ink">No extra add-on capacity</strong> ({riskOffer.risk_tier} tier, score {riskOffer.risk_score ?? "—"}).
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Indicative Govt Scheme Matcher (Item 5) */}
              <div className="sb-surface p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-ink">Check cheaper govt. credit first</p>
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                    Indicative
                  </span>
                </div>
                <p className="text-slatebrand leading-relaxed">
                  For amounts ≤ ₹50,000, government-backed schemes may offer lower interest than NBFC credit:
                </p>
                <ul className="space-y-1.5 text-slate-700">
                  <li className="flex items-start justify-between gap-2 border-t border-rule pt-1.5">
                    <span>
                      <strong>PM SVANidhi</strong> (Street / micro vendors, 1st–3rd tranche)
                    </span>
                    <a
                      href="https://pmsvanidhi.mohua.gov.in/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-bluebrand font-semibold underline shrink-0"
                    >
                      Portal
                    </a>
                  </li>
                  <li className="flex items-start justify-between gap-2 border-t border-rule pt-1.5">
                    <span>
                      <strong>PMMY MUDRA Shishu</strong> (Micro-enterprise up to ₹50k)
                    </span>
                    <a
                      href="https://www.jansamarth.in/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-bluebrand font-semibold underline shrink-0"
                    >
                      JanSamarth
                    </a>
                  </li>
                </ul>
                <p className="text-[10px] text-slatebrand">
                  Verify exact eligibility &amp; current rates on the official portal.
                </p>
              </div>

              {/* Graduation Preview (Item 4) */}
              <div className="sb-surface p-4 space-y-1 text-xs bg-emerald-50/50 border-emerald-200">
                <p className="font-bold text-emerald-900">On-time repayment graduation</p>
                <p className="text-emerald-800 leading-relaxed">
                  Repaying on schedule unlocks up to{" "}
                  <strong className="tabular-nums">
                    {formatINR(Math.round((affordability.recommended_safe_loan || 0) * 1.15))}
                  </strong>{" "}
                  (+15%) for your next festival restock.
                </p>
              </div>
            </aside>
          </div>
        )
      )}
    </div>
  );
}
