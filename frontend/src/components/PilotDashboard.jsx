import { useEffect, useState } from "react";
import { Activity, BarChart3, FlaskConical, ShieldAlert } from "lucide-react";
import { api } from "../api";

export default function PilotDashboard() {
  const [stream,setStream] = useState(null);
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

  return (
    <div className="space-y-6">
      {stream && <section className="bg-white rounded-xl border p-5 text-sm">
        <h2 className="font-bold">Event processing</h2>
        <p>{stream.unpublished} unpublished events · Redis {stream.cache.status}
          {stream.cache.hits != null && ` · ${stream.cache.hits} hits / ${stream.cache.misses} misses`}</p>
        {stream.processed.map(r=><p key={r.consumer_name}>{r.consumer_name} processed {r.processed} events</p>)}
        {stream.sample_published_event.event_id && <p>{stream.sample_published_event.event_type} · {stream.sample_published_event.produced_at}</p>}
      </section>}
      {pilot && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#00BAF2]" />
                Pilot Success Targets ({pilot.pilot_window_days} Days, {pilot.target_merchants} Merchants)
              </h2>
              <p className="text-xs text-slate-500">
                Pre-pilot target benchmarks and current session totals (not live field telemetry).
              </p>
            </div>
            <div className="flex gap-4 text-right">
              <div>
                <span className="text-xs text-slate-500 block">Session Applications</span>
                <strong className="text-xl text-[#002970]">{pilot.live_applications_count}</strong>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Unnecessary Debt Saved</span>
                <strong className="text-xl text-emerald-700">₹{pilot.total_borrowing_saved_inr.toLocaleString()}</strong>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {pilot.targets.map((t) => (
              <div key={t.metric} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-xs font-semibold text-slate-500">{t.metric}</p>
                <p className="text-2xl font-bold text-[#002970]">{t.current_session || t.target}</p>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-500">Target: {t.target}</span>
                  <span className="px-2 py-0.5 rounded-full bg-sky-100 text-[#002970] font-bold text-[10px]">
                    {t.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {backtest && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-[#00BAF2]" />
                {backtest.label} — {backtest.merchants_simulated} Merchants (Seed {backtest.seed})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {backtest.assumptions.shock_scenario}. Default: {backtest.assumptions.default_definition}.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500 font-semibold">Naive Approval / Default</p>
              <p className="text-xl font-bold text-slate-800 mt-1">
                {backtest.naive_lending.approval_rate_pct}% / {backtest.naive_lending.simulated_default_rate_pct}%
              </p>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <p className="text-xs text-emerald-800 font-semibold">StockBridge Approval / Default</p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                {backtest.stockbridge_lending.approval_rate_pct}% / {backtest.stockbridge_lending.simulated_default_rate_pct}%
              </p>
            </div>
            <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200">
              <p className="text-xs text-[#002970] font-semibold">Avg Borrowing Reduction</p>
              <p className="text-xl font-bold text-[#002970] mt-1">
                {backtest.stockbridge_lending.avg_borrowing_reduction_pct}%
              </p>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs text-slate-500 font-semibold">Avg Effective APR (IRR)</p>
              <p className="text-xl font-bold text-slate-800 mt-1">
                {backtest.stockbridge_lending.avg_effective_apr_pct}%
              </p>
            </div>
          </div>

          {backtest.stress_grid?.length > 0 && (
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-500 uppercase bg-slate-50">
                  <tr>
                    <th className="py-2 px-3">QR Inflow Shock</th>
                    <th className="py-2 px-3">Baseline (50% Inflow) Approval / Shortfall</th>
                    <th className="py-2 px-3">StockBridge Approval / Shortfall</th>
                    <th className="py-2 px-3">Newly Reachable (Partial)</th>
                    <th className="py-2 px-3 text-right">Avg Debt Reduction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {backtest.stress_grid.map((row) => (
                    <tr key={row.shock_drop_pct}>
                      <td className="py-2 px-3 font-semibold text-slate-800">-{row.shock_drop_pct}% Sales Shock</td>
                      <td className="py-2 px-3 text-slate-600">{row.baseline_approval_pct}% / {row.baseline_shortfall_pct}%</td>
                      <td className="py-2 px-3 font-semibold text-emerald-700">{row.stockbridge_approval_pct}% / {row.stockbridge_shortfall_pct}%</td>
                      <td className="py-2 px-3 font-semibold text-[#002970]">+{row.newly_reachable_pct ?? 0}% segment</td>
                      <td className="py-2 px-3 text-right font-bold text-[#002970]">{row.avg_borrowing_reduction_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Append-Only Audit Trail */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <Activity className="w-5 h-5 text-[#002970]" />
          Hash-Chained Append-Only Audit Trail (PII Masked)
        </h3>
        {loading ? (
          <p className="text-xs text-slate-500 py-4">Loading audit logs...</p>
        ) : logs.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
            <ShieldAlert className="w-4 h-4" />
            No audit events recorded yet. Submit a merchant workflow to generate audit logs.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-500 uppercase bg-slate-50">
                <tr>
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Actor</th>
                  <th className="py-2 px-3">Action</th>
                  <th className="py-2 px-3">Entity</th>
                  <th className="py-2 px-3">Chain Hash</th>
                  <th className="py-2 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 px-3 font-mono text-[11px]">{log.created_at.slice(0, 19)}Z</td>
                    <td className="py-2 px-3 font-semibold">{log.actor_role} ({log.actor_id})</td>
                    <td className="py-2 px-3">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-[#002970] font-bold">{log.action}</span>
                    </td>
                    <td className="py-2 px-3 font-mono">{log.entity_id}</td>
                    <td className="py-2 px-3 font-mono text-[10px] text-emerald-700">{log.entry_hash || "—"}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{JSON.stringify(log.details)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
