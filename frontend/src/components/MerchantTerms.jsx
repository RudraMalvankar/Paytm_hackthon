import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function MerchantTerms({ applicationId }) {
  const [application, setApplication] = useState(null);
  const [repayments, setRepayments] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      const appData = await api.getApplication(applicationId);
      setApplication(appData);
      if (["SIMULATED_DISBURSED", "DISBURSED", "REPAYING", "CLOSED"].includes(appData?.status)) {
        const rep = await api.getRepayments(applicationId).catch(() => []);
        setRepayments(Array.isArray(rep) ? rep : []);
      } else {
        setRepayments([]);
      }
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId]);

  async function accept() {
    setBusy(true);
    try {
      await api.acceptTerms(applicationId, application.kfs.terms_version);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function payNextInstallment(repayId) {
    setBusy(true);
    try {
      await api.simulateRepayment(repayId);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const terms = application?.kfs;
  const statusLabel = (application?.status || "Loading").replace(/_/g, " ");
  const paidCount = repayments.filter((r) => r.status === "PAID").length;
  const nextPending = repayments.find((r) => r.status !== "PAID");

  return (
    <section aria-label="Key Facts Statement and terms" className="sb-summary p-6 space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-200 pb-4">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wider text-slatebrand font-semibold">
            Key Facts Statement (Simulated)
          </p>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white border border-sky-200 text-xs font-bold text-ink">
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={refresh}
            className="sb-btn-secondary px-3 py-1.5 min-h-[34px] text-xs inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Refresh
          </button>
          {["PENDING_LENDER_REVIEW", "APPROVED_PENDING_ACCEPTANCE"].includes(application?.status) && (
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
              onClick={async () => {
                try {
                  await api.cancelApplication(applicationId);
                  await refresh();
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              Cancel request
            </button>
          )}
          {application?.status === "SIMULATED_DISBURSED" && paidCount === 0 && (
            <button
              type="button"
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100"
              onClick={async () => {
                try {
                  await api.cancelApplication(applicationId);
                  await refresh();
                } catch (e) {
                  setError(e.message);
                }
              }}
            >
              Exit under Cooling-Off
            </button>
          )}
        </div>
      </div>

      {terms && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs text-slatebrand font-medium">Principal amount</p>
              <p className="text-[32px] font-bold text-ink tabular-nums leading-tight">
                {formatINR(terms.sanctioned_amount)}
              </p>
            </div>
            <div className="text-xs text-slatebrand text-right">
              <p>
                Tenure: <strong className="text-ink">{terms.tenure_days} days</strong>
              </p>
              {terms.terms_version && (
                <p className="mt-0.5">
                  Terms version: <strong className="text-ink">{terms.terms_version}</strong>
                </p>
              )}
            </div>
          </div>

          <dl className="divide-y divide-sky-200/70 text-sm border-t border-sky-200">
            <div className="py-2.5 flex justify-between gap-2">
              <dt className="text-slatebrand">Interest</dt>
              <dd className="tabular-nums font-semibold text-ink">{formatINR(terms.total_interest)}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt className="text-slatebrand">Financed fee</dt>
              <dd className="tabular-nums font-semibold text-ink">{formatINR(terms.processing_fee)}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt className="text-slatebrand">Effective annualised cost (APR)</dt>
              <dd className="tabular-nums font-semibold text-ink">{terms.apr_effective_pct}%</dd>
            </div>
            <div className="pt-3 flex justify-between gap-2 border-t-2 border-ink">
              <dt className="font-bold text-ink">Total repayable</dt>
              <dd className="tabular-nums text-base font-bold text-ink">
                {formatINR(terms.total_repayable)}
              </dd>
            </div>
          </dl>

          <div className="text-xs text-slatebrand border-t border-sky-200 pt-3 space-y-1">
            <p>
              <strong className="text-ink">Repayment start buffer:</strong> 7-day grace window after stock delivery (disclosed upfront in KFS).
            </p>
            <p>
              <strong className="text-ink">Cooling-off period:</strong> Minimum 3 working days KFS validity &amp; penalty-free exit window per RBI Digital Lending Directions.
            </p>
          </div>
        </div>
      )}

      {application?.status === "APPROVED_PENDING_ACCEPTANCE" && (
        <button
          type="button"
          disabled={busy}
          onClick={accept}
          className="sb-btn-primary w-full sm:w-auto px-6 text-sm font-semibold"
        >
          {busy ? "Accepting..." : "Accept these terms"}
        </button>
      )}

      {["SIMULATED_DISBURSED", "DISBURSED", "REPAYING", "CLOSED"].includes(application?.status) && (
        <div className="space-y-4 pt-2">
          <div role="status" className="text-xs font-semibold text-emerald-800 border border-emerald-200 p-3.5 bg-emerald-50 rounded-lg flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {application.status === "CLOSED"
                ? "Loan fully repaid — next-cycle credit limit graduation unlocked."
                : "Simulated payout released to supplier. Daily QR-linked repayment schedule active."}
            </span>
          </div>

          {repayments.length > 0 && (
            <div className="bg-white border border-rule rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-ink">
                    Repayment Schedule ({paidCount}/{repayments.length} paid)
                  </h4>
                  <p className="text-xs text-slatebrand">
                    Auto-deducted from daily Paytm QR settlements
                  </p>
                </div>
                {nextPending && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => payNextInstallment(nextPending.id)}
                    className="sb-btn-primary px-4 text-xs min-h-[38px]"
                  >
                    {busy ? "Processing..." : `Simulate Pay ${formatINR(nextPending.amount_due)}`}
                  </button>
                )}
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-rule border-t border-rule text-xs">
                {repayments.slice(0, 12).map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2 tabular-nums">
                    <span className="text-slatebrand">{r.due_date}</span>
                    <span className="font-semibold text-ink">{formatINR(r.amount_due)}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        r.status === "PAID"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-paper text-slatebrand"
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="sb-alert p-3 text-xs font-medium">
          {error}
        </p>
      )}
    </section>
  );
}
