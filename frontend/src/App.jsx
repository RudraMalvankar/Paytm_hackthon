import { useEffect, useState } from "react";
import { Building2, ShieldCheck, Store, BarChart3, CheckCircle2 } from "lucide-react";
import { api } from "./api";
import MerchantInputStep from "./components/MerchantInputStep";
import ConsentAnalysisStep from "./components/ConsentAnalysisStep";
import OrderOptimiserStep from "./components/OrderOptimiserStep";
import LenderDashboard from "./components/LenderDashboard";
import PilotDashboard from "./components/PilotDashboard";

const STEPS = [
  "1. Invoice / Voice Input",
  "2. QR Consent & Affordability",
  "3. Safe Order Optimisation",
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
    <div className="min-h-screen flex flex-col bg-[#F4F7FA]">
      {/* Header */}
      <header className="bg-[#002970] text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#00BAF2] flex items-center justify-center font-bold text-[#002970] text-lg shadow">
              SB
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight">Paytm StockBridge AI</h1>
                <span className="text-[11px] bg-[#00BAF2]/20 text-[#00BAF2] border border-[#00BAF2]/40 px-2 py-0.5 rounded-full font-medium">
                  PS-3 Credit MVP
                </span>
              </div>
              <p className="text-xs text-blue-200">Finance the need, not unnecessary debt.</p>
            </div>
          </div>

          <nav className="flex items-center gap-2 bg-white/10 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab("merchant")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "merchant" ? "bg-[#00BAF2] text-[#002970] shadow" : "text-blue-100 hover:bg-white/10"
              }`}
            >
              <Store className="w-4 h-4" />
              Merchant App
            </button>
            <button
              onClick={() => setActiveTab("lender")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "lender" ? "bg-[#00BAF2] text-[#002970] shadow" : "text-blue-100 hover:bg-white/10"
              }`}
            >
              <Building2 className="w-4 h-4" />
              Lender & Payouts
            </button>
            <button
              onClick={() => setActiveTab("pilot")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "pilot" ? "bg-[#00BAF2] text-[#002970] shadow" : "text-blue-100 hover:bg-white/10"
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Pilot & Audit
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeTab === "merchant" && (
          <div className="space-y-6">
            {/* Merchant Persona Selector & Stepper */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-blue-50 text-[#002970]">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Active Merchant Persona
                  </label>
                  <select
                    value={selectedMerchantId}
                    onChange={(e) => {
                      setSelectedMerchantId(e.target.value);
                      resetWorkflow();
                    }}
                    className="block mt-0.5 text-sm font-semibold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {merchants.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {m.business_name} (Cash: ₹{m.cash_in_hand.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {STEPS.map((label, idx) => (
                  <button
                    key={label}
                    onClick={() => {
                      if (idx === 0 || (idx === 1 && extraction) || (idx === 2 && affordabilityData)) {
                        setMerchantStep(idx);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      merchantStep === idx
                        ? "bg-[#002970] text-white"
                        : idx < merchantStep
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {submittedApp ? (
              <div className="bg-white rounded-2xl p-8 shadow-sm border border-emerald-200 text-center space-y-4">
                <CheckCircle2 className="w-14 h-14 text-emerald-500 mx-auto" />
                <h2 className="text-2xl font-bold text-slate-900">
                  Optimised Plan Submitted to Regulated Lender!
                </h2>
                <p className="text-slate-600 max-w-xl mx-auto">
                  Application <span className="font-mono font-bold text-[#002970]">{submittedApp.id}</span> has been
                  routed to our Bank/NBFC partner for KYC & credit policy decision.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    onClick={() => setActiveTab("lender")}
                    className="px-5 py-2.5 rounded-xl bg-[#002970] text-white font-semibold hover:bg-blue-900 transition"
                  >
                    Open Lender Review Dashboard →
                  </button>
                  <button
                    onClick={resetWorkflow}
                    className="px-5 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200 transition"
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

      <footer className="bg-white border-t border-slate-200 py-3 text-center text-xs text-slate-500">
        Paytm StockBridge AI | Team TheNextBigThing (Rudra, Sweta, Bhoomi) | Simulated MVP data for hackathon demonstration
      </footer>
    </div>
  );
}
