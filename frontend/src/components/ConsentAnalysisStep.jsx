import { useEffect, useState } from "react";
import { AlertTriangle, Download, Loader2, Lock, Plus, Trash2, Upload } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function ConsentAnalysisStep({ merchant, extraction, onUpdateExtraction, onAnalyzed }) {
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

  const updateItems = (nextItems) => {
    const normalized = nextItems.map((it) => {
      const qty = Math.max(1, Number(it.qty) || 1);
      const unit_price = Math.max(0, Number(it.unit_price) || 0);
      return { ...it, qty, unit_price, total: Math.round(qty * unit_price) };
    });
    const nextTotal = normalized.reduce((s, it) => s + it.total, 0);
    onUpdateExtraction?.({
      ...extraction,
      items: normalized,
      total_amount: nextTotal,
    });
  };

  const handleFieldChange = (id, field, value) => {
    updateItems(extraction.items.map((it) => (it.id === id ? { ...it, [field]: value } : it)));
  };

  const handleRemoveItem = (id) => {
    if (extraction.items.length <= 1) return;
    updateItems(extraction.items.filter((it) => it.id !== id));
  };

  const handleAddItem = () => {
    const idx = extraction.items.length + 1;
    updateItems([
      ...extraction.items,
      {
        id: `custom-${Date.now()}-${idx}`,
        name: "New Stock Item",
        qty: 1,
        unit_price: 500,
        total: 500,
        priority: "essential",
        margin_pct: 15,
      },
    ]);
  };

  const downloadSampleCsv = () => {
    const rows = ["date,inflow_amount,tx_count"];
    const base = Date.now();
    for (let i = 14; i >= 1; i--) {
      const d = new Date(base - i * 86400000).toISOString().slice(0, 10);
      const amt = 2400 + ((i * 350) % 1200);
      rows.push(`${d},${amt},${18 + (i % 7)}`);
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sample_paytm_qr_14d.csv";
    a.click();
    URL.revokeObjectURL(url);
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
      <div className="sb-surface p-5 sm:p-6 space-y-1">
        <h2 className="text-2xl sm:text-[28px] font-bold text-ink">
          Review order &amp; cash-flow consent
        </h2>
        <p className="text-xs sm:text-sm text-slatebrand">
          Invoice <span className="font-mono font-semibold text-ink">{extraction.invoice_number}</span> · {extraction.supplier_name} · Extraction confidence{" "}
          <span className="font-semibold text-emerald-700">{Math.round(extraction.extraction_confidence * 100)}%</span>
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
            <div className="px-5 py-3.5 border-b border-rule flex flex-wrap items-center justify-between gap-2 bg-paper/60">
              <div>
                <h3 className="text-sm font-bold text-ink">Extracted order items</h3>
                <p className="text-xs text-slatebrand">Fix any quantity, price, or priority before checking affordability.</p>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="sb-btn-secondary px-3 min-h-[34px] text-xs inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add item
              </button>
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                  <tr>
                    <th className="py-3 px-5 font-medium">Product</th>
                    <th className="py-3 px-3 font-medium">Priority</th>
                    <th className="py-3 px-3 font-medium text-right">Qty</th>
                    <th className="py-3 px-3 font-medium text-right">Unit price (₹)</th>
                    <th className="py-3 px-5 font-medium text-right">Amount</th>
                    <th className="py-3 px-3 font-medium text-right"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {extraction.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-5">
                        <input
                          type="text"
                          value={item.name}
                          aria-label={`Product name for ${item.name}`}
                          onChange={(e) => handleFieldChange(item.id, "name", e.target.value)}
                          className="sb-input w-full min-h-[36px] px-2.5 text-sm font-medium text-ink"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={item.priority}
                          aria-label={`Priority for ${item.name}`}
                          onChange={(e) => handleFieldChange(item.id, "priority", e.target.value)}
                          className="sb-input min-h-[36px] px-2 text-xs font-medium"
                        >
                          <option value="essential">Essential</option>
                          <option value="high_margin">High margin</option>
                          <option value="festival">Festival</option>
                          <option value="optional">Optional</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={1}
                          value={item.qty}
                          aria-label={`Quantity for ${item.name}`}
                          onChange={(e) => handleFieldChange(item.id, "qty", e.target.value)}
                          className="sb-input w-20 min-h-[36px] px-2 text-right tabular-nums text-sm"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={item.unit_price}
                          aria-label={`Unit price for ${item.name}`}
                          onChange={(e) => handleFieldChange(item.id, "unit_price", e.target.value)}
                          className="sb-input w-24 min-h-[36px] px-2 text-right tabular-nums text-sm"
                        />
                      </td>
                      <td className="py-2.5 px-5 text-right tabular-nums font-semibold text-ink">
                        {formatINR(item.total)}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          disabled={extraction.items.length <= 1}
                          title="Remove item"
                          className="p-1.5 rounded-lg text-slatebrand hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-ink bg-paper">
                    <td colSpan={4} className="py-3.5 px-5 text-xs uppercase tracking-wider font-semibold text-ink">
                      Order subtotal
                    </td>
                    <td className="py-3.5 px-5 text-right tabular-nums text-base font-bold text-ink">
                      {formatINR(extraction.total_amount)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="md:hidden divide-y divide-rule">
              {extraction.items.map((item) => (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex justify-between items-center gap-2">
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => handleFieldChange(item.id, "name", e.target.value)}
                      className="sb-input flex-1 min-h-[36px] px-2.5 text-sm font-semibold text-ink"
                    />
                    <span className="font-bold text-ink text-sm tabular-nums shrink-0">{formatINR(item.total)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) => handleFieldChange(item.id, "qty", e.target.value)}
                      className="sb-input min-h-[36px] px-2 text-xs tabular-nums"
                      placeholder="Qty"
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.unit_price}
                      onChange={(e) => handleFieldChange(item.id, "unit_price", e.target.value)}
                      className="sb-input min-h-[36px] px-2 text-xs tabular-nums"
                      placeholder="Price"
                    />
                    <select
                      value={item.priority}
                      onChange={(e) => handleFieldChange(item.id, "priority", e.target.value)}
                      className="sb-input min-h-[36px] px-2 text-xs"
                    >
                      <option value="essential">Essential</option>
                      <option value="high_margin">High margin</option>
                      <option value="festival">Festival</option>
                      <option value="optional">Optional</option>
                    </select>
                  </div>
                </div>
              ))}
              <div className="p-4 bg-paper border-t-2 border-ink flex justify-between items-center">
                <span className="text-xs uppercase tracking-wider font-semibold text-ink">Order subtotal</span>
                <span className="text-base font-bold text-ink tabular-nums">{formatINR(extraction.total_amount)}</span>
              </div>
            </div>
          </div>

          {qrHistory.length > 0 && (
            <div className="sb-surface p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wider font-semibold text-slatebrand">
                  Daily QR inflows (last {qrHistory.length} days)
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={downloadSampleCsv}
                    className="text-xs font-medium text-slatebrand hover:text-ink inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Sample CSV
                  </button>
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
