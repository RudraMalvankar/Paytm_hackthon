import { useState } from "react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function BusinessExpense({ merchantId, onSubmitted }) {
  const [purpose, setPurpose] = useState("repair");
  const [amount, setAmount] = useState("");
  const [evidence, setEvidence] = useState("");
  const [consent, setConsent] = useState(false);
  const [options, setOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const need = {
    merchant_id: merchantId,
    purpose,
    requested_paise: Math.round(Number(amount) * 100),
  };

  async function act(tenure) {
    setBusy(true);
    setError("");
    try {
      if (tenure) {
        onSubmitted(await api.businessApplication({ ...need, evidence, tenure_days: tenure }));
      } else {
        const detail = await api.getMerchantDetail(merchantId);
        const existing = detail.consents.find((c) => c.scope === "PAYTM_UPI_QR_HISTORY_60D");
        if (!existing?.granted) await api.recordConsent({ merchant_id: merchantId, granted: true });
        setOptions(await api.productOptions(need));
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="sb-surface p-5 text-sm">
      <summary className="cursor-pointer font-semibold text-ink min-h-[40px] flex items-center justify-between">
        <span>Other business purpose: repair, equipment, or working capital</span>
        <span className="text-xs text-slatebrand font-normal ml-2">No supplier invoice required</span>
      </summary>

      <form
        className="mt-5 pt-4 border-t border-rule grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          act();
        }}
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="biz-purpose" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
              Business purpose
            </label>
            <select
              id="biz-purpose"
              className="sb-input w-full px-3 text-sm"
              value={purpose}
              onChange={(e) => {
                setPurpose(e.target.value);
                setOptions([]);
              }}
            >
              <option value="repair">Repair</option>
              <option value="equipment">Equipment</option>
              <option value="working_capital">Working capital</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="biz-amount" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
              Amount needed (₹)
            </label>
            <input
              id="biz-amount"
              className="sb-input w-full px-3 text-sm tabular-nums text-right"
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setOptions([]);
              }}
            />
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-ink p-3 rounded-[4px] bg-paper border border-rule cursor-pointer">
          <input
            type="checkbox"
            required
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              setOptions([]);
            }}
            className="mt-0.5 accent-ink"
          />
          <span>Use my last 60 days of QR receipts to assess affordability for this purpose.</span>
        </label>

        <div>
          <button type="submit" disabled={busy} className="sb-btn-secondary px-5 text-xs font-semibold">
            {busy ? "Checking terms..." : "Compare repayment terms"}
          </button>
        </div>
      </form>

      {options.length > 0 && (
        <div className="mt-5 pt-4 border-t border-rule space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="biz-evidence" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
              Describe the expense or reference your estimate (min 8 chars)
            </label>
            <textarea
              id="biz-evidence"
              className="sb-input w-full p-3 text-sm"
              rows={2}
              maxLength={500}
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
            />
          </div>

          <div className="divide-y divide-rule border-t border-b border-rule">
            {options.map((o) => (
              <div key={o.tenure_days} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="tabular-nums text-ink">
                  <strong>{o.tenure_days} days</strong> · fee {formatINR(o.fee)} · interest{" "}
                  {formatINR(o.interest)} · total {formatINR(o.total_repayable)}
                </span>
                {o.affordable ? (
                  <button
                    type="button"
                    className="sb-btn-primary px-4 text-xs font-semibold min-h-[38px]"
                    disabled={busy || evidence.trim().length < 8}
                    onClick={() => act(o.tenure_days)}
                  >
                    Submit for review
                  </button>
                ) : (
                  <span className="text-xs text-slatebrand">
                    Outside current capacity or product minimum
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="sb-alert p-3 mt-4 text-xs font-medium">
          {error}
        </p>
      )}
    </details>
  );
}
