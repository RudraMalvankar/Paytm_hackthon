import { Store, MapPin, ArrowRight, Wallet, CheckCircle2, Clock } from "lucide-react";

const STORE_META = {
  "M-RAMESH-001": {
    tag: "Recommended",
    tagCls: "bg-sky-50 text-[#002970] border-sky-200",
    lang: "Hinglish",
    desc: "Everyday kirana store preparing for Makar Sankranti restock.",
  },
  "M-SUNITA-002": {
    tag: "Marathi",
    tagCls: "bg-indigo-50 text-indigo-700 border-indigo-200",
    lang: "Marathi",
    desc: "Busy supermart with strong daily sales and good repayment history.",
  },
  "M-VIKRAM-003": {
    tag: "KYC Pending",
    tagCls: "bg-amber-50 text-amber-700 border-amber-200",
    lang: "Hinglish",
    desc: "Smaller dairy & provision shop — shows safe credit limits.",
  },
  "M-PATEL-004": {
    tag: "No Loan Needed",
    tagCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    lang: "Hinglish",
    desc: "High cash balance — shows how we avoid unnecessary borrowing.",
  },
};

export default function DemoStoreLogin({ merchants, onSelectStore }) {
  return (
    <div className="max-w-4xl mx-auto py-6 sm:py-10 px-1 space-y-8">
      {/* Clean, friendly welcome header */}
      <div className="text-center space-y-3 max-w-2xl mx-auto">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-semibold text-[#002970]">
          Paytm for Business • Demo
        </span>
        <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
          Choose a shop to get started
        </h2>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          Tap any demo store below. Your voice assistant will greet you, show your sales, and help
          you plan a safe festival order.
        </p>
      </div>

      {/* Spacious 2x2 Store Grid */}
      {merchants.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 text-center text-sm text-slate-500 border border-slate-200 shadow-xs">
          Loading demo stores...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {merchants.map((m) => {
            const meta = STORE_META[m.id] || {
              tag: "Demo",
              tagCls: "bg-slate-50 text-slate-700 border-slate-200",
              lang: "Hinglish",
              desc: m.category,
            };
            const verified = m.kyc_status === "VERIFIED";
            return (
              <button
                key={m.id}
                onClick={() => onSelectStore(m.id)}
                className="group text-left bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#002970] hover:shadow-lg transition-all flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#002970] to-[#00BAF2] text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Store className="w-6 h-6" />
                    </div>
                    <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${meta.tagCls}`}>
                      {meta.tag}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-[#002970] transition">
                      {m.business_name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <span>{m.name}</span>
                      <span>•</span>
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>{m.city}</span>
                    </p>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{meta.desc}</p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <Wallet className="w-3.5 h-3.5 text-[#00BAF2]" />
                      ₹{Number(m.cash_in_hand).toLocaleString("en-IN")}
                    </span>
                    <span className={`inline-flex items-center gap-1 ${verified ? "text-emerald-700" : "text-amber-700"}`}>
                      {verified ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                      {verified ? "Verified" : "Pending KYC"}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#002970] group-hover:translate-x-1 transition">
                    Open <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Simple 3-step guide for first-time users */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-center">
        {[
          { step: "1", title: "Pick a store", sub: "Hear your festival greeting" },
          { step: "2", title: "Enter your cash", sub: "See your safe buying budget" },
          { step: "3", title: "Review your list", sub: "Send to supplier or get terms" },
        ].map((item) => (
          <div key={item.step} className="bg-white/70 rounded-2xl p-4 border border-slate-200/70">
            <div className="w-7 h-7 rounded-full bg-[#002970] text-white text-xs font-bold flex items-center justify-center mx-auto mb-2">
              {item.step}
            </div>
            <div className="text-sm font-bold text-slate-900">{item.title}</div>
            <div className="text-xs text-slate-500 mt-0.5">{item.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
