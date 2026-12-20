import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Lock, Upload } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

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
      setCsvNotice(`Saved ${res.days_imported} unverified days (avg ${formatINR(res.avg_daily_inflow)}/day).`);
      loadQrHistory();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingCsv(false);
    }
  };

  const requestedLoan = Math.max(0, extraction.total_amount - merchant.cash_in_hand);
  const maxInflow = Math.max(...qrHistory.map((q) => q.inflow_amount), 1);
  const obligationsTotal = merchant.monthly_rent + merchant.monthly_utilities + merchant.existing_emi;

  const handleAnalyze = async () => {
    if (!consented) {
      setError("Explicit merchant consent is required to analyse 60-day UPI QR cash flows.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const detail = await api.getMerchantDetail(merchant.id);
      if (!detail.consents.find((c) => c.scope === "PAYTM_UPI_QR_HISTORY_60D")?.granted) {
        await api.recordConsent({
          merchant_id: merchant.id,
          scope: "PAYTM_UPI_QR_HISTORY_60D",
          granted: true,
        });
      }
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
    <div className="space-y-6">
      <div className="border-b border-ink pb-4 space-y-1">
        <h2 className="text-2xl sm:text-[28px] font-semibold text-ink">
          Review order &amp; cash-flow consent
        </h2>
        <p className="text-xs sm:text-sm text-slatebrand">
          Invoice {extraction.invoice_number} · {extraction.supplier_name} · Extraction confidence{" "}
          {Math.round(extraction.extraction_confidence * 100)}%
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 cols: Order Table + QR Pulse */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {extraction.anomalies?.length > 0 && (
            <div role="alert" className="sb-alert p-4 space-y-1.5">
              <p className="text-xs uppercase tracking-wider font-semibold text-ink">
                Anomalies flagged ({extraction.anomalies.length})
              </p>
              {extraction.anomalies.map((a, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-ink">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    [{a.code}] {a.message}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="sb-surface overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                  <tr>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-3 font-medium text-right">Qty</th>
                    <th className="py-3 px-3 font-medium text-right">Unit price</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {extraction.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3.5 px-5 font-medium text-ink">{item.name}</td>
                      <td className="py-3.5 px-3 text-xs text-slatebrand capitalize">
                        {item.priority.replace("_", " ")}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-slatebrand">{item.qty}</td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-slatebrand">
                        {formatINR(item.unit_price)}
                      </td>
                      <td className="py-3.5 px-5 text-right tabular-nums font-medium text-ink">
                        {formatINR(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-ink bg-paper">
                    <td colSpan={4} className="py-3.5 px-5 text-xs uppercase tracking-wider font-semibold text-ink">
                      Order subtotal
                    </td>
                    <td className="py-3.5 px-5 text-right tabular-nums text-base font-semibold text-ink">
                      {formatINR(extraction.total_amount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="md:hidden divide-y divide-rule">
              {extraction.items.map((item) => (
                <div key={item.id} className="p-4 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium text-ink text-sm">{item.name}</span>
                    <span className="font-semibold text-ink text-sm tabular-nums">{formatINR(item.total)}</span>
                  </div>
                  <div className="text-xs text-slatebrand capitalize tabular-nums">
                    {item.qty} × {formatINR(item.unit_price)} · {item.priority.replace("_", " ")}
                  </div>
                </div>
              ))}
              <div className="p-4 bg-paper border-t-2 border-ink flex justify-between items-center">
                <span className="text-xs uppercase tracking-wider font-semibold text-ink">Order subtotal</span>
                <span className="text-base font-semibold text-ink tabular-nums">{formatINR(extraction.total_amount)}</span>
              </div>
            </div>
          </div>

          {qrHistory.length > 0 && (
            <div className="sb-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wider font-medium text-slatebrand">
                  Daily QR inflows (last {qrHistory.length} days)
                </p>
                <label className="text-xs font-semibold text-ink underline cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {uploadingCsv ? "Importing..." : "Upload QR/bank CSV"}
                  <input
                    type="file"
                    accept=".csv,.txt"
                    className="sr-only"
                    onChange={(e) => handleQrCsvUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
              {csvNotice && (
                <p role="status" className="text-xs text-ink font-medium">
                  {csvNotice}
                </p>
              )}
              <div className="flex items-end gap-1 h-14 pt-1">
                {qrHistory.map((q, i) => (
                  <div
                    key={i}
                    title={`${q.tx_date}: ${formatINR(q.inflow_amount)} (${q.tx_count} txns)`}
                    className="flex-1 bg-bluebrand hover:bg-ink"
                    style={{ height: `${Math.max(15, Math.round((q.inflow_amount / maxInflow) * 100))}%` }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right 4 cols: Mint Financing Summary & Consent */}
        <aside className="lg:col-span-4 sb-summary p-6 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
              Amount being assessed
            </p>
            <p className="text-[32px] sm:text-[36px] font-semibold text-ink tabular-nums leading-tight mt-1">
              {formatINR(requestedLoan)}
            </p>
            <p className="text-xs text-slatebrand mt-1">Financing gap requested</p>
          </div>

          <dl className="space-y-2.5 text-sm border-t border-ink/20 pt-4">
            <div className="flex justify-between gap-2">
              <dt className="text-slatebrand">Order total</dt>
              <dd className="tabular-nums font-medium text-ink">{formatINR(extraction.total_amount)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slatebrand">Your contribution</dt>
              <dd className="tabular-nums font-medium text-ink">− {formatINR(merchant.cash_in_hand)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-t-2 border-ink pt-3">
              <dt className="font-semibold text-ink">Financing requested</dt>
              <dd className="tabular-nums font-semibold text-ink">{formatINR(requestedLoan)}</dd>
            </div>
          </dl>

          <label className="flex items-start gap-2.5 p-3.5 rounded-[4px] border border-ink/40 bg-surface cursor-pointer">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="mt-1 accent-ink"
            />
            <span className="text-xs text-ink leading-relaxed">
              <Lock className="w-3.5 h-3.5 inline mr-1 -mt-0.5" aria-hidden="true" />
              I consent to analysing my last 60 days of UPI QR inflows and monthly obligations (
              {formatINR(obligationsTotal)}) to compute a safe borrowing limit.
            </span>
          </label>

          {error && (
            <p role="alert" className="sb-alert p-3 text-xs font-medium">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleAnalyze}
            disabled={loading}
            className="sb-btn-primary w-full inline-flex items-center justify-center gap-2 text-sm font-semibold"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {loading ? "Checking cash flow..." : "Check cash flow & affordability"}
          </button>
        </aside>
      </div>
    </div>
  );
}
