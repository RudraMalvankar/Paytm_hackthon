import { useEffect, useState } from "react";
import { api } from "../api";
import { formatINR } from "../utils/format";

export default function PilotDashboard() {
  const [stream, setStream] = useState(null);
  const [pilot, setPilot] = useState(null);
  const [backtest, setBacktest] = useState(null);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.streamStatus().then(setStream).catch(console.error),
      api.getPilotMetrics().then(setPilot).catch(console.error),
      api.getBacktest().then(setBacktest).catch(console.error),
      api.getAuditLogs().then(setLogs).catch(console.error),
    ]).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div role="status" className="space-y-6 animate-pulse">
        <div className="sb-surface p-6 h-24 bg-slate-100" />
        <div className="sb-surface p-6 h-52 bg-slate-100" />
        <div className="sb-surface p-6 h-52 bg-slate-100" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="sb-surface p-5 sm:p-6 space-y-1">
        <h2 className="text-2xl sm:text-[28px] font-bold text-ink">Pilot metrics &amp; backtest</h2>
        <p className="text-xs sm:text-sm text-slatebrand">
          Synthetic targets, stress-test simulation results, and append-only audit trail.
        </p>
      </div>

      {stream && (
        <section aria-label="Event processing" className="sb-surface p-5 space-y-2 text-xs sm:text-sm">
          <h3 className="text-base font-semibold text-ink">Event processing</h3>
          <p className="text-slatebrand tabular-nums">
            {stream.unpublished} unpublished events · Redis {stream.cache.status}
            {stream.cache.hits != null && ` · ${stream.cache.hits} hits / ${stream.cache.misses} misses`}
          </p>
          {stream.processed.map((r) => (
            <p key={r.consumer_name} className="text-xs text-slatebrand tabular-nums">
              {r.consumer_name}: {r.processed} events processed
            </p>
          ))}
          {stream.sample_published_event?.event_id && (
            <p className="text-xs text-ink">
              Latest event: {stream.sample_published_event.event_type} · {stream.sample_published_event.produced_at}
            </p>
          )}
        </section>
      )}

      {pilot && (
        <section aria-label="Pilot targets" className="sb-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-rule flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-ink">
                Pilot targets ({pilot.pilot_window_days} days, {pilot.target_merchants} merchants)
              </h3>
              <p className="text-xs text-slatebrand">
                Target benchmarks and current session totals — not live field telemetry.
              </p>
            </div>
            <div className="flex gap-6 text-right tabular-nums">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slatebrand">Applications</p>
                <p className="text-lg font-semibold text-ink">{pilot.live_applications_count}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-slatebrand">Debt saved</p>
                <p className="text-lg font-semibold text-ink">{formatINR(pilot.total_borrowing_saved_inr)}</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                <tr>
                  <th className="py-2.5 px-5 font-medium">Metric</th>
                  <th className="py-2.5 px-3 font-medium text-right">Session / current</th>
                  <th className="py-2.5 px-3 font-medium text-right">Target</th>
                  <th className="py-2.5 px-5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {pilot.targets.map((t) => (
                  <tr key={t.metric}>
                    <td className="py-3 px-5 font-medium text-ink">{t.metric}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">
                      {t.current_session || t.target}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-slatebrand">{t.target}</td>
                    <td className="py-3 px-5 text-xs uppercase tracking-wider text-slatebrand">{t.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {backtest && (
        <section aria-label="Synthetic backtest" className="sb-surface overflow-hidden">
          <div className="px-5 py-4 border-b border-rule space-y-1">
            <h3 className="text-lg font-semibold text-ink">
              {backtest.label} ({backtest.merchants_simulated} merchants, seed {backtest.seed})
            </h3>
            <p className="text-xs text-slatebrand">
              Synthetic result — {backtest.assumptions.shock_scenario}. Default: {backtest.assumptions.default_definition}.
            </p>
          </div>

          <dl className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-rule border-b border-rule text-sm">
            <div className="p-4">
              <dt className="text-xs text-slatebrand">Naive approval / default</dt>
              <dd className="text-lg font-semibold text-ink tabular-nums mt-1">
                {backtest.naive_lending.approval_rate_pct}% / {backtest.naive_lending.simulated_default_rate_pct}%
              </dd>
            </div>
            <div className="p-4 bg-mint/40">
              <dt className="text-xs text-slatebrand">StockBridge approval / default</dt>
              <dd className="text-lg font-semibold text-ink tabular-nums mt-1">
                {backtest.stockbridge_lending.approval_rate_pct}% / {backtest.stockbridge_lending.simulated_default_rate_pct}%
              </dd>
            </div>
            <div className="p-4">
              <dt className="text-xs text-slatebrand">Avg borrowing reduction</dt>
              <dd className="text-lg font-semibold text-ink tabular-nums mt-1">
                {backtest.stockbridge_lending.avg_borrowing_reduction_pct}%
              </dd>
            </div>
            <div className="p-4">
              <dt className="text-xs text-slatebrand">Avg effective APR (IRR)</dt>
              <dd className="text-lg font-semibold text-ink tabular-nums mt-1">
                {backtest.stockbridge_lending.avg_effective_apr_pct}%
              </dd>
            </div>
          </dl>

          {backtest.stress_grid?.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-paper border-b border-rule uppercase tracking-wider text-slatebrand">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">QR shock</th>
                    <th className="py-2.5 px-3 font-medium">Baseline approval / shortfall</th>
                    <th className="py-2.5 px-3 font-medium">StockBridge approval / shortfall</th>
                    <th className="py-2.5 px-3 font-medium">Newly reachable</th>
                    <th className="py-2.5 px-5 font-medium text-right">Debt reduction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule tabular-nums">
                  {backtest.stress_grid.map((row) => (
                    <tr key={row.shock_drop_pct}>
                      <td className="py-2.5 px-5 font-medium text-ink">−{row.shock_drop_pct}%</td>
                      <td className="py-2.5 px-3 text-slatebrand">
                        {row.baseline_approval_pct}% / {row.baseline_shortfall_pct}%
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-ink">
                        {row.stockbridge_approval_pct}% / {row.stockbridge_shortfall_pct}%
                      </td>
                      <td className="py-2.5 px-3 text-slatebrand">+{row.newly_reachable_pct ?? 0}%</td>
                      <td className="py-2.5 px-5 text-right font-semibold text-ink">
                        {row.avg_borrowing_reduction_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section aria-label="Audit trail" className="sb-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-rule">
          <h3 className="text-base font-semibold text-ink">Hash-chained audit trail (PII masked)</h3>
        </div>
        {loading ? (
          <p className="text-xs text-slatebrand p-5" role="status">
            Loading audit logs...
          </p>
        ) : logs.length === 0 ? (
          <p className="text-xs text-slatebrand p-5">
            No audit events recorded yet. Submit a merchant workflow to generate logs.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-paper border-b border-rule uppercase tracking-wider text-slatebrand">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Actor</th>
                  <th className="py-2.5 px-3 font-medium">Action</th>
                  <th className="py-2.5 px-3 font-medium">Entity</th>
                  <th className="py-2.5 px-3 font-medium">Hash</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 tabular-nums text-slatebrand whitespace-nowrap">
                      {log.created_at.slice(0, 19)}Z
                    </td>
                    <td className="py-2.5 px-3 font-medium text-ink">
                      {log.actor_role} ({log.actor_id})
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-ink">{log.action}</td>
                    <td className="py-2.5 px-3 text-slatebrand">{log.entity_id}</td>
                    <td className="py-2.5 px-3 text-slatebrand truncate max-w-[120px]">{log.entry_hash || "—"}</td>
                    <td className="py-2.5 px-4 text-slatebrand truncate max-w-[260px]">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
