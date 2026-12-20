import { ArrowRight, MapPin } from "lucide-react";
import { formatINR } from "../utils/format";

const STORE_META = {
  "M-RAMESH-001": {
    label: "Hinglish · Recommended",
    desc: "Kirana store preparing for Makar Sankranti restock.",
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
      <div className="space-y-2 border-b border-ink pb-5">
        <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
          Demo ledger
        </p>
        <h2 className="text-2xl sm:text-[32px] font-semibold leading-tight text-ink">
          Select a merchant store
        </h2>
        <p className="text-sm text-slatebrand max-w-2xl leading-relaxed">
          Choose a demo profile to open its voice greeting, sales ledger, available funds, and restock plan.
        </p>
      </div>

      {merchants.length === 0 ? (
        <div className="sb-surface p-8 text-sm text-slatebrand" role="status">
          Loading demo stores...
        </div>
      ) : (
        <div className="sb-surface overflow-hidden">
          <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-3 bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand font-medium">
            <div className="col-span-5">Store / Owner</div>
            <div className="col-span-3">Status</div>
            <div className="col-span-2 text-right">Cash on hand</div>
            <div className="col-span-2 text-right">Action</div>
          </div>
          <div className="divide-y divide-rule">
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
                  className="w-full text-left px-5 py-5 hover:bg-mint/40 transition grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-center group"
                >
                  <div className="sm:col-span-5 space-y-1 min-w-0">
                    <div className="text-base font-semibold text-ink">
                      {m.business_name}
                    </div>
                    <div className="text-xs text-slatebrand flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{m.name}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" aria-hidden="true" />
                        {m.city}
                      </span>
                    </div>
                    <div className="text-xs text-slatebrand/90 pt-0.5">
                      {meta.desc}
                    </div>
                  </div>

                  <div className="sm:col-span-3 text-xs space-y-1">
                    <div className="font-medium text-ink">
                      {verified ? "KYC Verified" : "KYC Pending"}
                    </div>
                    <div className="text-slatebrand">{meta.label}</div>
                  </div>

                  <div className="sm:col-span-2 sm:text-right tabular-nums">
                    <span className="text-xs text-slatebrand sm:hidden mr-2">Cash on hand:</span>
                    <span className="text-base font-semibold text-ink">
                      {formatINR(m.cash_in_hand)}
                    </span>
                  </div>

                  <div className="sm:col-span-2 flex sm:justify-end">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink border-b border-ink pb-0.5 group-hover:text-slatebrand group-hover:border-slatebrand">
                      Open store
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2 border-t border-rule text-xs text-slatebrand">
        <div>
          <p className="font-semibold text-ink mb-1">1. Open store</p>
          <p className="leading-relaxed">Hear the festival restock greeting and review starter items.</p>
        </div>
        <div>
          <p className="font-semibold text-ink mb-1">2. Enter available funds</p>
          <p className="leading-relaxed">Grant consent to size a safe limit from 60-day QR inflows.</p>
        </div>
        <div>
          <p className="font-semibold text-ink mb-1">3. Review ledger &amp; terms</p>
          <p className="leading-relaxed">Share the list with a supplier or proceed to financing review.</p>
        </div>
      </div>
    </div>
  );
}
