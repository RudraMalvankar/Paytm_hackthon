import { useEffect, useState } from "react";
import { Activity, BarChart3, ShieldAlert } from "lucide-react";
import { api } from "../api";

export default function PilotDashboard() {
  const [pilot, setPilot] = useState(null);
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    api.getPilotMetrics().then(setPilot).catch(console.error);
    api.getAuditLogs().then(setLogs).catch(console.error);
  }, []);

  return (
    <div className="space-y-6">
      {pilot && (
        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#00BAF2]" />
                First Pilot Telemetry: {pilot.pilot_window_days} Days, {pilot.target_merchants} Merchants
              </h2>
              <p className="text-xs text-slate-500">
                Live comparison against pilot success targets & failure guardrails.
              </p>
            </div>
            <div className="flex gap-4 text-right">
              <div>
                <span className="text-xs text-slate-500 block">Live Applications</span>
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
                <p className="text-2xl font-bold text-[#002970]">{t.current}</p>
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-slate-500">Target: {t.target}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                    {t.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Immutable Audit Trail */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-4">
        <h3 className="font-bold text-slate-900 flex items-center gap-2">
          <Activity className="w-5 h-5 text-[#002970]" />
          Immutable Compliance & Consent Audit Trail
        </h3>
        {logs.length === 0 ? (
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
