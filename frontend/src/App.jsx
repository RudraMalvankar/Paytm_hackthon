import { useEffect, useState } from "react";
import {
  Building2,
  Store,
  BarChart3,
  CheckCircle2,
  MapPin,
  BadgeCheck,
  Wallet,
  Check,
  Mic,
} from "lucide-react";
import { api } from "./api";
import MerchantInputStep from "./components/MerchantInputStep";
import ConsentAnalysisStep from "./components/ConsentAnalysisStep";
import OrderOptimiserStep from "./components/OrderOptimiserStep";
import LenderDashboard from "./components/LenderDashboard";
import BusinessExpense from "./components/BusinessExpense";
import MerchantTerms from "./components/MerchantTerms";
import PilotDashboard from "./components/PilotDashboard";
import VoiceCopilot from "./components/VoiceCopilot";
import DemoStoreLogin from "./components/DemoStoreLogin";

const STEPS = [
  { num: 1, label: "Invoice / Voice Input", sub: "OCR & Speech AI" },
  { num: 2, label: "Consent & Affordability", sub: "60d Cash-Flow Check" },
  { num: 3, label: "Safe Order Optimisation", sub: "Constrained Plan" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("copilot"); // copilot | merchant | lender | pilot
  const [loggedInMerchantId, setLoggedInMerchantId] = useState(null);
  const [merchantStep, setMerchantStep] = useState(0);
  const [merchants, setMerchants] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [selectedMerchantId, setSelectedMerchantId] = useState("M-RAMESH-001");
  const [customOwnFunds, setCustomOwnFunds] = useState(null);

  // Workflow state
  const [extraction, setExtraction] = useState(null);
  const [affordabilityData, setAffordabilityData] = useState(null);
  const [optimisation, setOptimisation] = useState(null);
  const [submittedApp, setSubmittedApp] = useState(null);

  useEffect(() => {
    api.getMerchants().then(setMerchants).catch(console.error);
    api.getSuppliers().then(setSuppliers).catch(console.error);
  }, []);

  const selectedMerchant = merchants.find((m) => m.id === selectedMerchantId) || merchants[0];
  const effectiveMerchant = selectedMerchant
    ? { ...selectedMerchant, cash_in_hand: customOwnFunds !== null ? customOwnFunds : selectedMerchant.cash_in_hand }
    : selectedMerchant;

  const resetWorkflow = () => {
    setMerchantStep(0);
    setExtraction(null);
    setAffordabilityData(null);
    setOptimisation(null);
    setSubmittedApp(null);
    setCustomOwnFunds(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB]">
      {/* Clean Sticky Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br from-[#002970] to-[#00BAF2] flex items-center justify-center font-extrabold text-white text-sm shadow-sm">
              SB
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  Paytm StockBridge AI
                </h1>
                <span className="hidden sm:inline-flex items-center text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-sky-50 text-[#002970] border border-sky-200/80">
                  PS-3 Credit
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                Finance the need, not unnecessary debt.
              </p>
            </div>
          </div>

          {/* Segmented Navigation */}
          <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70 shrink-0">
            {[
              { id: "copilot", label: "Home", icon: Mic },
              { id: "merchant", label: "Bill & Loan", icon: Store },
              { id: "lender", label: "Lender", icon: Building2 },
              { id: "pilot", label: "Metrics", icon: BarChart3 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? "bg-white text-[#002970] shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? "text-[#00BAF2]" : "text-slate-400"}`} />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {activeTab === "merchant" && (
          <div className="space-y-5">
            {/* Compact Merchant Context Bar */}
            <div className="bg-white rounded-xl px-4 py-3 shadow-xs border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 hidden sm:inline">
                  Merchant
                </span>
                <select
                  value={selectedMerchantId}
                  onChange={(e) => {
                    api.setActiveMerchant(e.target.value);
                    setSelectedMerchantId(e.target.value);
                    resetWorkflow();
                  }}
                  className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#00BAF2]/40 cursor-pointer transition"
                >
                  {merchants.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} — {m.business_name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedMerchant && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 text-slate-600 border border-slate-200/70">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    {selectedMerchant.city}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-medium">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    KYC {selectedMerchant.kyc_status}
                  </span>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 text-[#002970] border border-sky-200/80 font-semibold tabular-nums">
                    <Wallet className="w-3.5 h-3.5 text-[#00BAF2]" />
                    <span>Cash: ₹</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={effectiveMerchant.cash_in_hand}
                      onChange={(e) => setCustomOwnFunds(Math.max(0, Number(e.target.value) || 0))}
                      title="Edit merchant's available cash on hand"
                      className="w-20 bg-white/90 border border-sky-200 rounded px-1.5 py-0.5 text-xs font-bold text-[#002970] focus:outline-none focus:ring-1 focus:ring-[#00BAF2]"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Clean 3-Column Equal Stepper */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {STEPS.map((st, idx) => {
                const isCurrent = merchantStep === idx;
                const isDone = idx < merchantStep;
                const canClick = idx === 0 || (idx === 1 && extraction) || (idx === 2 && affordabilityData);
                return (
                  <button
                    key={st.num}
                    onClick={() => canClick && setMerchantStep(idx)}
                    disabled={!canClick}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl text-left border transition-all ${
                      isCurrent
                        ? "bg-white border-[#002970] ring-1 ring-[#002970]/20 shadow-sm"
                        : isDone
                        ? "bg-white border-emerald-200 hover:border-emerald-300"
                        : "bg-white/60 border-slate-200/70 opacity-60 cursor-not-allowed"
                    }`}
                  >
                    <span
                      className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-xs font-bold ${
                        isCurrent
                          ? "bg-[#002970] text-white"
                          : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {isDone ? <Check className="w-4 h-4" /> : st.num}
                    </span>
                    <div className="min-w-0">
                      <div className={`text-xs font-bold truncate ${isCurrent ? "text-[#002970]" : "text-slate-800"}`}>
                        {st.label}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{st.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {!submittedApp && merchantStep === 0 && <BusinessExpense key={selectedMerchantId} merchantId={selectedMerchantId} onSubmitted={setSubmittedApp} />}
            {submittedApp ? (
              <div className="bg-white rounded-2xl p-10 shadow-sm border border-emerald-200 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900">
                  {submittedApp.status === "APPROVED_PENDING_ACCEPTANCE"
                    ? "Pre-Qualified Credit Available — Accept KFS to Pay Supplier"
                    : "Application submitted to simulated lender"}
                </h2>
                <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
                  Application <span className="font-mono font-bold text-[#002970] bg-blue-50 px-2 py-0.5 rounded">{submittedApp.id}</span>{" "}
                  {submittedApp.status === "APPROVED_PENDING_ACCEPTANCE"
                    ? "is pre-qualified under your 80% surplus ceiling. Accept the Key Facts Statement below to release simulated supplier settlement."
                    : "has been submitted for simulated review. Final terms require your acceptance before a simulated payout."}
                </p>
                <MerchantTerms applicationId={submittedApp.id} />
                <div className="flex justify-center gap-3 pt-3">
                  <button
                    onClick={() => setActiveTab("lender")}
                    className="px-5 py-2.5 rounded-xl bg-[#002970] text-white text-sm font-semibold hover:bg-blue-900 transition shadow-sm"
                  >
                    Open Lender Review Dashboard →
                  </button>
                  <button
                    onClick={resetWorkflow}
                    className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition"
                  >
                    Start new application
                  </button>
                </div>
              </div>
            ) : (
              <>
                {merchantStep === 0 && (
                  <MerchantInputStep
                    merchantId={selectedMerchantId}
                    suppliers={suppliers}
                    onExtracted={(data) => {
                      setExtraction(data);
                      setMerchantStep(1);
                    }}
                  />
                )}
                {merchantStep === 1 && extraction && effectiveMerchant && (
                  <ConsentAnalysisStep
                    merchant={effectiveMerchant}
                    extraction={extraction}
                    onAnalyzed={(affData) => {
                      setAffordabilityData(affData);
                      setMerchantStep(2);
                    }}
                  />
                )}
                {merchantStep === 2 && extraction && affordabilityData && effectiveMerchant && (
                  <OrderOptimiserStep
                    merchant={effectiveMerchant}
                    extraction={extraction}
                    affordabilityData={affordabilityData}
                    optimisation={optimisation}
                    setOptimisation={setOptimisation}
                    onSubmitted={(appRes) => setSubmittedApp(appRes)}
                  />
                )}
              </>
            )}
          </div>
        )}

        {activeTab === "copilot" && !loggedInMerchantId && (
          <DemoStoreLogin
            merchants={merchants}
            onSelectStore={(id) => {
              api.setActiveMerchant(id);
              setSelectedMerchantId(id);
              setLoggedInMerchantId(id);
              resetWorkflow();
            }}
          />
        )}

        {activeTab === "copilot" && loggedInMerchantId && effectiveMerchant && (
          <VoiceCopilot
            merchant={effectiveMerchant}
            onCashChange={(val) => setCustomOwnFunds(val)}
            onSwitchStore={() => setLoggedInMerchantId(null)}
            onHandoverToOptimiser={(items) => {
              const totalAmount = items.reduce((s, i) => s + (Number(i.total) || 0), 0);
              setExtraction({
                invoice_number: `EST-${Date.now().toString().slice(-6)}`,
                supplier_id: items[0]?.supplier_id || "SUP-001",
                supplier_name: items[0]?.supplier_name || "Shree Ganesh Agro Distributors",
                items: items.map((i) => ({
                  id: i.id,
                  name: i.name,
                  qty: i.qty,
                  unit_price: i.unit_price,
                  total: i.total,
                  priority: i.priority,
                  margin_pct: i.margin_pct,
                })),
                total_amount: totalAmount,
                extraction_confidence: 0.96,
                source_mode: "voice_copilot",
                extraction_provider: "supplier_catalog",
                anomalies: [],
              });
              setActiveTab("merchant");
              setMerchantStep(1);
            }}
          />
        )}

        {activeTab === "lender" && <LenderDashboard />}
        {activeTab === "pilot" && <PilotDashboard />}
      </main>

      <footer className="bg-white border-t border-slate-200/80 py-3.5 text-center text-xs text-slate-500">
        Paytm StockBridge AI • Team <span className="font-semibold text-slate-700">TheNextBigThing</span> (Rudra, Sweta, Bhoomi) • Illustrative figures & simulated partner integrations
      </footer>
    </div>
  );
}
