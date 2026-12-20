import { useEffect, useState } from "react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function MerchantTerms({ applicationId }) {
  const [application, setApplication] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setApplication(await api.getApplication(applicationId));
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

  const terms = application?.kfs;
  const statusLabel = (application?.status || "Loading").replace(/_/g, " ");

  return (
    <section aria-label="Key Facts Statement and terms" className="sb-summary p-6 space-y-5 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-ink pb-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
            Key Facts Statement (Simulated)
          </p>
          <p className="text-base font-semibold text-ink mt-0.5">
            Status: {statusLabel}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <button type="button" onClick={refresh} className="underline font-semibold text-ink hover:text-slatebrand">
            Refresh status
          </button>
          {["PENDING_LENDER_REVIEW", "APPROVED_PENDING_ACCEPTANCE"].includes(application?.status) && (
            <button
              type="button"
              className="underline font-medium text-slatebrand hover:text-ink"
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
        </div>
      </div>

      {terms && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="text-xs text-slatebrand">Principal amount</p>
              <p className="text-[32px] font-semibold text-ink tabular-nums leading-tight">
                {formatINR(terms.sanctioned_amount)}
              </p>
            </div>
            <div className="text-xs text-slatebrand text-right">
              <p>Tenure: <strong className="text-ink">{terms.tenure_days} days</strong></p>
              {terms.terms_version && (
                <p className="mt-0.5">Terms version: <strong className="text-ink">{terms.terms_version}</strong></p>
              )}
            </div>
          </div>

          <dl className="divide-y divide-ink/20 text-sm border-t border-ink/20">
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slatebrand">Interest</dt>
              <dd className="tabular-nums font-medium text-ink">{formatINR(terms.total_interest)}</dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slatebrand">Financed fee</dt>
              <dd className="tabular-nums font-medium text-ink">{formatINR(terms.processing_fee)}</dd>
            </div>
            <div className="py-2 flex justify-between gap-2">
              <dt className="text-slatebrand">Effective annualised cost (APR)</dt>
              <dd className="tabular-nums font-medium text-ink">{terms.apr_effective_pct}%</dd>
            </div>
            <div className="pt-3 flex justify-between gap-2 border-t-2 border-ink">
              <dt className="font-semibold text-ink">Total repayable</dt>
              <dd className="tabular-nums text-base font-semibold text-ink">
                {formatINR(terms.total_repayable)}
              </dd>
            </div>
          </dl>

          <div className="text-xs text-slatebrand border-t border-ink/20 pt-3 space-y-1">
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

      {application?.status === "SIMULATED_DISBURSED" && (
        <p role="status" className="text-xs font-semibold text-ink border border-ink p-3 bg-surface rounded-[4px]">
          Simulated payout released. No real money moved.
        </p>
      )}

      {error && (
        <p role="alert" className="sb-alert p-3 text-xs font-medium">
          {error}
        </p>
      )}
    </section>
  );
}
