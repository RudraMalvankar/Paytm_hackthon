import { useEffect, useState } from "react";
import { Building2, ShieldCheck, Store, BarChart3, CheckCircle2, MapPin, BadgeCheck, Wallet } from "lucide-react";
import { api } from "./api";
import MerchantInputStep from "./components/MerchantInputStep";
import ConsentAnalysisStep from "./components/ConsentAnalysisStep";
import OrderOptimiserStep from "./components/OrderOptimiserStep";
import LenderDashboard from "./components/LenderDashboard";
import PilotDashboard from "./components/PilotDashboard";

const STEPS = [
  { num: 1, label: "Invoice / Voice Input", sub: "OCR & Speech AI" },
  { num: 2, label: "QR Consent & Affordability", sub: "60d Cash-Flow Check" },
  { num: 3, label: "Safe Order Optimisation", sub: "Constrained Plan" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("merchant"); // merchant | lender | pilot
  const [merchantStep, setMerchantStep] = useState(0);
  const [merchants, setMerchants] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [selectedMerchantId, setSelectedMerchantId] = useState("M-RAMESH-001");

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

  const resetWorkflow = () => {
    setMerchantStep(0);
    setExtraction(null);
    setAffordabilityData(null);
    setOptimisation(null);
    setSubmittedApp(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6FA]">
      {/* Executive Fintech Header */}
      <header className="bg-gradient-to-r from-[#001B4E] via-[#002970] to-[#003996] text-white shadow-lg border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#00BAF2] to-[#0095D9] flex items-center justify-center font-extrabold text-[#001B4E] text-base shadow-md ring-2 ring-white/20">
              SB
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold tracking-tight text-white">Paytm StockBridge AI</h1>
                <span className="text-[10px] uppercase tracking-wider bg-[#00BAF2]/15 text-[#38D2FF] border border-[#00BAF2]/35 px-2.5 py-0.5 rounded-full font-semibold">
                  PS-3 Working Capital
                </span>
              </div>
              <p className="text-xs text-blue-200/90">Finance the need, not unnecessary debt.</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden md:flex items-center gap-1.5 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              AI Engine & Gateway Live
            </div>

            <nav className="flex items-center gap-1 bg-black/20 p-1 rounded-xl border border-white/10">
              {[
                { id: "merchant", label: "Merchant App", icon: Store },
                { id: "lender", label: "Lender & Payouts", icon: Building2 },
                { id: "pilot", label: "Pilot & Audit", icon: BarChart3 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      active
                        ? "bg-[#00BAF2] text-[#001B4E] shadow-sm"
                        : "text-blue-100/90 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === "merchant" && (
          <div className="space-y-6">
            {/* Merchant Persona & Stepper Bar */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="p-2.5 rounded-xl bg-sky-50 text-[#002970] border border-sky-100">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                      Merchant Account
                    </label>
                    {selectedMerchant && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <BadgeCheck className="w-3 h-3" />
                        KYC {selectedMerchant.kyc_status} • Score {selectedMerchant.credit_score}
                      </span>
                    )}
                  </div>
                  <select
                    value={selectedMerchantId}
                    onChange={(e) => {
                      setSelectedMerchantId(e.target.value);
                      resetWorkflow();
                    }}
                    className="block text-sm font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer pr-4"
                  >
                    {merchants.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {m.business_name}
                      </option>
                    ))}
                  </select>
                  {selectedMerchant && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {selectedMerchant.city}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700 tabular-nums">
                        <Wallet className="w-3 h-3 text-[#00BAF2]" />
                        Own Cash: ₹{selectedMerchant.cash_in_hand.toLocaleString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* 3-Stage Stepper */}
              <div className="flex items-center gap-2 flex-wrap">
                {STEPS.map((st, idx) => {
                  const isCurrent = merchantStep === idx;
                  const isDone = idx < merchantStep;
                  const canClick = idx === 0 || (idx === 1 && extraction) || (idx === 2 && affordabilityData);
                  return (
                    <button
                      key={st.num}
                      onClick={() => canClick && setMerchantStep(idx)}
                      disabled={!canClick}
                      className={`flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-left border transition-all ${
                        isCurrent
                          ? "bg-[#002970] text-white border-[#002970] shadow-sm"
                          : isDone
                          ? "bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-50"
                          : "bg-slate-50 text-slate-400 border-slate-200/80 cursor-not-allowed"
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold ${
                          isCurrent
                            ? "bg-[#00BAF2] text-[#002970]"
                            : isDone
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-200 text-slate-500"
                        }`}
                      >
                        {isDone ? "✓" : st.num}
                      </span>
                      <div>
                        <div className="text-xs font-bold leading-tight">{st.label}</div>
                        <div className={`text-[10px] ${isCurrent ? "text-blue-200" : "text-slate-400"}`}>{st.sub}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {submittedApp ? (
              <div className="bg-white rounded-2xl p-10 shadow-sm border border-emerald-200 text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-9 h-9 text-emerald-600" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Optimised Plan Submitted to Regulated Lender
                </h2>
                <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
                  Application <span className="font-mono font-bold text-[#002970] bg-blue-50 px-2 py-0.5 rounded">{submittedApp.id}</span> has been
                  routed to our Bank/NBFC partner for KYC verification, Key Fact Statement (KFS) issuance, and direct supplier settlement.
                </p>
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
                    Start New Stock Order
                  </button>
                </div>
              </div>
            ) : (
              <>
                {merchantStep === 0 && (
                  <MerchantInputStep
                    suppliers={suppliers}
                    onExtracted={(data) => {
                      setExtraction(data);
                      setMerchantStep(1);
                    }}
                  />
                )}
                {merchantStep === 1 && extraction && selectedMerchant && (
                  <ConsentAnalysisStep
                    merchant={selectedMerchant}
                    extraction={extraction}
                    onAnalyzed={(affData) => {
                      setAffordabilityData(affData);
                      setMerchantStep(2);
                    }}
                  />
                )}
                {merchantStep === 2 && extraction && affordabilityData && selectedMerchant && (
                  <OrderOptimiserStep
                    merchant={selectedMerchant}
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

        {activeTab === "lender" && <LenderDashboard />}
        {activeTab === "pilot" && <PilotDashboard />}
      </main>

      <footer className="bg-white border-t border-slate-200/80 py-3.5 text-center text-xs text-slate-500">
        Paytm StockBridge AI • Team <span className="font-semibold text-slate-700">TheNextBigThing</span> (Rudra, Sweta, Bhoomi) • Illustrative figures & simulated partner integrations for MVP demonstration
      </footer>
    </div>
  );
}
