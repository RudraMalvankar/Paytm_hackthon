import { ArrowRight, CheckCircle2, Clock, MapPin, Store } from "lucide-react";
import { formatINR } from "../utils/format";

const STORE_META = {
  "M-RAMESH-001": {
    label: "Hinglish · Recommended",
    desc: "Kirana store preparing for Makar Sankranti restock.",
    highlight: true,
  },
  "M-SUNITA-002": {
    label: "Marathi · High volume",
    desc: "Supermart with steady daily QR inflows and repayment history.",
  },
  "M-VIKRAM-003": {
    label: "Hinglish · Pending KYC",
    desc: "Provision & dairy shop illustrating safe capacity caps.",
  },
  "M-PATEL-004": {
    label: "Hinglish · High cash",
    desc: "Sufficient cash on hand — illustrates zero-loan planning.",
  },
};

export default function DemoStoreLogin({ merchants, onSelectStore }) {
  return (
    <div className="space-y-8 py-2">
      {/* Welcoming Hero Banner */}
      <div className="sb-surface p-6 sm:p-8 bg-gradient-to-r from-ink to-[#003b99] text-white border-0">
        <div className="max-w-2xl space-y-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-bluebrand text-xs font-bold tracking-wide">
            <Store className="w-3.5 h-3.5" aria-hidden="true" />
            Paytm Merchant Demo
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-white">
            Choose a store to open
          </h2>
          <p className="text-sm text-white/85 leading-relaxed">
            Pick a demo merchant profile to hear the Soundbox restock alert, check 60-day QR cash flows, and plan a safe supplier order.
          </p>
        </div>
      </div>

      {merchants.length === 0 ? (
        <div className="sb-surface p-8 text-sm text-slatebrand text-center" role="status">
          Loading demo stores...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {merchants.map((m) => {
            const meta = STORE_META[m.id] || {
              label: "Demo store",
              desc: m.category,
            };
            const verified = m.kyc_status === "VERIFIED";
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectStore(m.id)}
                className={`sb-surface text-left p-5 sm:p-6 transition-all hover:border-bluebrand hover:shadow-md flex flex-col justify-between gap-5 group ${
                  meta.highlight ? "ring-2 ring-bluebrand/40" : ""
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold text-ink group-hover:text-bluebrand transition-colors">
                        {m.business_name}
                      </h3>
                      <p className="text-xs text-slatebrand flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="font-medium text-slate-700">{m.name}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" aria-hidden="true" />
                          {m.city}
                        </span>
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                        verified
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      {verified ? (
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Clock className="w-3 h-3" aria-hidden="true" />
                      )}
                      {verified ? "KYC Verified" : "KYC Pending"}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slatebrand leading-relaxed">
                    {meta.desc}
                  </p>

                  <div className="inline-block px-2.5 py-1 rounded-md bg-paper border border-rule text-[11px] font-medium text-slatebrand">
                    {meta.label}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-rule">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-slatebrand font-semibold">
                      Cash on hand
                    </p>
                    <p className="text-lg font-bold text-ink tabular-nums">
                      {formatINR(m.cash_in_hand)}
                    </p>
                  </div>
                  <span className="sb-btn-primary px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[38px]">
                    Open Store
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Simple 3-step guide */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        {[
          { num: "1", title: "Open store", desc: "Hear the festival restock greeting and review starter items." },
          { num: "2", title: "Enter available cash", desc: "Grant consent to size a safe limit from 60-day QR inflows." },
          { num: "3", title: "Review plan & terms", desc: "Share the list with a supplier or accept safe financing." },
        ].map((step) => (
          <div key={step.num} className="sb-surface p-4 flex items-start gap-3">
            <span className="w-7 h-7 rounded-full bg-mint text-ink font-bold text-xs inline-flex items-center justify-center shrink-0">
              {step.num}
            </span>
            <div>
              <p className="font-semibold text-ink text-xs sm:text-sm">{step.title}</p>
              <p className="text-xs text-slatebrand mt-0.5 leading-relaxed">{step.desc}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
