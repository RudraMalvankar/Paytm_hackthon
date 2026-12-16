import { useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, TrendingUp, Loader2 } from "lucide-react";
import { api } from "../api";

export default function ConsentAnalysisStep({ merchant, extraction, onAnalyzed }) {
  const [consented, setConsented] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const requestedLoan = Math.max(0, extraction.total_amount - merchant.cash_in_hand);

  const handleAnalyze = async () => {
    if (!consented) {
      setError("Explicit merchant consent is required to analyse Paytm UPI QR cash flows.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.recordConsent({
        merchant_id: merchant.id,
        scope: "PAYTM_UPI_QR_HISTORY_60D",
        granted: true,
      });
      const data = await api.getAffordability(merchant.id);
      onAnalyzed(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      {/* Extracted Invoice Summary */}
      <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Extracted Supplier Order</h2>
            <p className="text-xs text-slate-500">
              Invoice <span className="font-mono font-semibold">{extraction.invoice_number}</span> •{" "}
              {extraction.supplier_name} • Confidence {Math.round(extraction.extraction_confidence * 100)}%
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-sky-50 text-[#002970] border border-sky-200">
            Total: ₹{extraction.total_amount.toLocaleString()}
          </span>
        </div>

        {extraction.anomalies?.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-1">
            {extraction.anomalies.map((a, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>[{a.code}] {a.message}</span>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50">
              <tr>
                <th className="py-2.5 px-3">Item</th>
                <th className="py-2.5 px-3">Qty</th>
                <th className="py-2.5 px-3">Unit Price</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {extraction.items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{item.name}</td>
                  <td className="py-2.5 px-3">{item.qty}</td>
                  <td className="py-2.5 px-3">₹{item.unit_price.toLocaleString()}</td>
                  <td className="py-2.5 px-3">
                    <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 capitalize">
                      {item.priority.replace("_", " ")}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold">₹{item.total.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Consent & Affordability Trigger */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-[#002970]">
            <Lock className="w-5 h-5" />
            <h3 className="font-bold text-base">Step 3: Consent & Cash-Flow Check</h3>
          </div>

          <div className="bg-slate-50 rounded-xl p-3.5 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Order Needed</span>
              <span className="font-bold">₹{extraction.total_amount.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Own Cash in Hand</span>
              <span className="font-bold text-emerald-700">- ₹{merchant.cash_in_hand.toLocaleString()}</span>
            </div>
            <div className="border-t border-slate-200 pt-2 flex justify-between">
              <span className="font-semibold text-slate-800">Credit Gap Requested</span>
              <span className="font-bold text-[#002970]">₹{requestedLoan.toLocaleString()}</span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-sky-200 bg-sky-50/40 cursor-pointer">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="mt-1 rounded text-[#002970]"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              I consent to <strong>Paytm StockBridge AI</strong> analysing my last 60 days of Paytm UPI QR inflows
              and stated monthly obligations (₹{(merchant.monthly_rent + merchant.monthly_utilities + merchant.existing_emi).toLocaleString()})
              to compute a safe borrowing limit.
            </span>
          </label>
        </div>

        {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#00BAF2] text-[#002970] font-bold hover:bg-sky-400 transition shadow-sm disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
          Run AI Cash-Flow & Affordability →
        </button>
      </div>
    </div>
  );
}
