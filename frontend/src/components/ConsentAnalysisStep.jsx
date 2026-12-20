import { useEffect, useState } from "react";
import { AlertTriangle, Lock, TrendingUp, Loader2, Activity, Upload } from "lucide-react";
import { api } from "../api";

export default function ConsentAnalysisStep({ merchant, extraction, onAnalyzed }) {
  const [consented, setConsented] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploadingCsv, setUploadingCsv] = useState(false);
  const [csvNotice, setCsvNotice] = useState("");
  const [qrHistory, setQrHistory] = useState([]);
  const [error, setError] = useState("");

  const loadQrHistory = () => {
    api
      .getMerchantDetail(merchant.id)
      .then((res) => setQrHistory(res.recent_qr_transactions || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadQrHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchant.id]);

  const handleQrCsvUpload = async (file) => {
    if (!file) return;
    setUploadingCsv(true);
    setError("");
    setCsvNotice("");
    try {
      const text = await file.text();
      const res = await api.uploadQrCsv(merchant.id, text);
      setCsvNotice(`Saved ${res.days_imported} unverified days (avg ₹${res.avg_daily_inflow.toLocaleString()}/day).`);
      loadQrHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingCsv(false);
    }
  };

  const requestedLoan = Math.max(0, extraction.total_amount - merchant.cash_in_hand);
  const maxInflow = Math.max(...qrHistory.map((q) => q.inflow_amount), 1);

  const handleAnalyze = async () => {
    if (!consented) {
      setError("Explicit merchant consent is required to analyse Paytm UPI QR cash flows.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const detail = await api.getMerchantDetail(merchant.id);
      if (!detail.consents.find(c => c.scope === "PAYTM_UPI_QR_HISTORY_60D")?.granted) await api.recordConsent({
        merchant_id: merchant.id,
        scope: "PAYTM_UPI_QR_HISTORY_60D",
        granted: true,
      });
      const data = await api.getAffordability(merchant.id);
      if (data.affordability?.eligibility_status && data.affordability.eligibility_status !== "ELIGIBLE_FOR_REVIEW") {
        setError(`Credit unavailable — ${data.affordability.eligibility_status.replaceAll("_", " ").toLowerCase()}.`);
        return;
      }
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
      <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Extracted Supplier Order</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Invoice <span className="font-mono font-semibold text-slate-700">{extraction.invoice_number}</span> •{" "}
              {extraction.supplier_name} • AI Confidence{" "}
              <span className="font-semibold text-emerald-700">{Math.round(extraction.extraction_confidence * 100)}%</span>
              {extraction.extraction_provider && (
                <span className="ml-2 px-2 py-0.5 rounded bg-sky-50 text-[#002970] border border-sky-200 text-[10px] font-bold uppercase">
                  {extraction.extraction_provider}
                </span>
              )}
            </p>
          </div>
          <span className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#002970] text-white tabular-nums shadow-sm">
            Order Total: ₹{extraction.total_amount.toLocaleString()}
          </span>
        </div>

        {extraction.anomalies?.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
            {extraction.anomalies.map((a, idx) => (
              <div key={idx} className="flex items-center gap-2 text-xs text-amber-800 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <span>[{a.code}] {a.message}</span>
              </div>
            ))}
          </div>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="w-full text-sm text-left">
            <thead className="text-[11px] text-slate-500 uppercase bg-slate-50/90 border-b border-slate-200/80">
              <tr>
                <th className="py-2.5 px-3.5">Line Item</th>
                <th className="py-2.5 px-3.5">Qty</th>
                <th className="py-2.5 px-3.5">Unit Price</th>
                <th className="py-2.5 px-3.5">Priority Tag</th>
                <th className="py-2.5 px-3.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {extraction.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/60 transition">
                  <td className="py-3 px-3.5 font-semibold text-slate-900">{item.name}</td>
                  <td className="py-3 px-3.5 tabular-nums">{item.qty}</td>
                  <td className="py-3 px-3.5 tabular-nums">₹{item.unit_price.toLocaleString()}</td>
                  <td className="py-3 px-3.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 capitalize">
                      {item.priority.replace("_", " ")}
                    </span>
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold tabular-nums text-slate-900">
                    ₹{item.total.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 30-Day Paytm UPI QR Inflow Preview */}
        {qrHistory.length > 0 && (
          <div className="bg-slate-50/80 rounded-xl p-4 border border-slate-200/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#00BAF2]" />
                Paytm UPI QR Daily Settlement Pulse (Last {qrHistory.length} Days)
              </span>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-[#002970] cursor-pointer hover:bg-slate-100 transition">
                <Upload className="w-3 h-3" />
                {uploadingCsv ? "Importing..." : "Upload Real QR/Bank CSV"}
                <input
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={(e) => handleQrCsvUpload(e.target.files?.[0])}
                />
              </label>
            </div>
            {csvNotice && <p className="text-[11px] text-emerald-700 font-semibold">{csvNotice}</p>}
            <div className="flex items-end gap-1 h-14 pt-1">
              {qrHistory.map((q, i) => {
                const h = Math.max(15, Math.round((q.inflow_amount / maxInflow) * 100));
                return (
                  <div
                    key={i}
                    title={`${q.tx_date}: ₹${q.inflow_amount.toLocaleString()} (${q.tx_count} txns)`}
                    className="flex-1 bg-[#00BAF2]/75 hover:bg-[#002970] rounded-t transition-all"
                    style={{ height: `${h}%` }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Consent & Affordability Trigger */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-[#002970]">
            <Lock className="w-5 h-5" />
            <h3 className="font-bold text-base">Step 3: Consent & Cash-Flow Check</h3>
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/70 space-y-2.5 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Supplier Order Value</span>
              <span className="font-bold tabular-nums">₹{extraction.total_amount.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Own Cash Applied</span>
              <span className="font-bold text-emerald-700 tabular-nums">- ₹{merchant.cash_in_hand.toLocaleString()}</span>
            </div>
            <div className="border-t border-slate-200 pt-2.5 flex justify-between items-center">
              <span className="font-bold text-slate-800">Credit Gap Requested</span>
              <span className="text-lg font-extrabold text-[#002970] tabular-nums">₹{requestedLoan.toLocaleString()}</span>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-sky-200 bg-sky-50/50 cursor-pointer hover:bg-sky-50 transition">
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
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-[#00BAF2] to-[#009CE0] text-[#001B4E] font-bold hover:brightness-105 transition shadow-sm disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
          Run AI Cash-Flow & Affordability →
        </button>
      </div>
    </div>
  );
}
