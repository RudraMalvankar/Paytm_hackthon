import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, MapPin } from "lucide-react";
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
  { num: 1, label: "Order reviewed", slug: "" },
  { num: 2, label: "Cash flow checked", slug: "review" },
  { num: 3, label: "Review financing", slug: "financing" },
];

const NAV_ITEMS = [
  { id: "copilot", label: "Home" },
  { id: "merchant", label: "Merchant" },
  { id: "lender", label: "Lender" },
  { id: "pilot", label: "Pilot" },
];

const SESSION_KEY = "sb_workflow_state_v1";

function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSession(patch) {
  try {
    const next = { ...loadSession(), ...patch };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function parseRoute(pathname) {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/lender") return { activeTab: "lender", merchantId: null, step: 0 };
  if (clean === "/pilot") return { activeTab: "pilot", merchantId: null, step: 0 };

  const storeMatch = clean.match(/^\/store\/([^/]+)$/);
  if (storeMatch) {
    return { activeTab: "copilot", merchantId: decodeURIComponent(storeMatch[1]), loggedIn: true, step: 0 };
  }

  const merchTermsMatch = clean.match(/^\/merchant\/([^/]+)\/terms\/([^/]+)$/);
  if (merchTermsMatch) {
    return {
      activeTab: "merchant",
      merchantId: decodeURIComponent(merchTermsMatch[1]),
      step: 0,
      appId: decodeURIComponent(merchTermsMatch[2]),
    };
  }

  const merchStepMatch = clean.match(/^\/merchant\/([^/]+)\/(review|financing)$/);
  if (merchStepMatch) {
    const step = merchStepMatch[2] === "review" ? 1 : 2;
    return { activeTab: "merchant", merchantId: decodeURIComponent(merchStepMatch[1]), step };
  }

  const merchMatch = clean.match(/^\/merchant(?:\/([^/]+))?$/);
  if (merchMatch) {
    return { activeTab: "merchant", merchantId: merchMatch[1] ? decodeURIComponent(merchMatch[1]) : null, step: 0 };
  }

  return { activeTab: "copilot", merchantId: null, loggedIn: false, step: 0 };
}

function buildPath({ activeTab, loggedInMerchantId, selectedMerchantId, merchantStep, viewAppId }) {
  if (activeTab === "lender") return "/lender";
  if (activeTab === "pilot") return "/pilot";
  if (activeTab === "copilot") {
    return loggedInMerchantId ? `/store/${encodeURIComponent(loggedInMerchantId)}` : "/";
  }
  const mid = encodeURIComponent(selectedMerchantId || "M-RAMESH-001");
  if (viewAppId) return `/merchant/${mid}/terms/${encodeURIComponent(viewAppId)}`;
  if (merchantStep === 1) return `/merchant/${mid}/review`;
  if (merchantStep === 2) return `/merchant/${mid}/financing`;
  return `/merchant/${mid}`;
}

export default function App() {
  const initialRoute = parseRoute(window.location.pathname);
  const saved = loadSession();

  const [activeTab, setActiveTab] = useState(initialRoute.activeTab);
  const [loggedInMerchantId, setLoggedInMerchantId] = useState(
    initialRoute.activeTab === "copilot" && initialRoute.loggedIn
      ? initialRoute.merchantId
      : saved.loggedInMerchantId || null
  );
  const [selectedMerchantId, setSelectedMerchantId] = useState(
    initialRoute.merchantId || saved.selectedMerchantId || "M-RAMESH-001"
  );
  const [merchantStep, setMerchantStep] = useState(() => {
    if (initialRoute.activeTab === "merchant") {
      if (initialRoute.step === 2 && saved.extraction && saved.affordabilityData) return 2;
      if (initialRoute.step === 1 && saved.extraction) return 1;
      return 0;
    }
    return 0;
  });

  const [merchants, setMerchants] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [customOwnFunds, setCustomOwnFunds] = useState(
    typeof saved.customOwnFunds === "number" ? saved.customOwnFunds : null
  );

  // Workflow state persisted across reloads
  const [extraction, setExtraction] = useState(saved.extraction || null);
  const [affordabilityData, setAffordabilityData] = useState(saved.affordabilityData || null);
  const [optimisation, setOptimisation] = useState(saved.optimisation || null);
  const [submittedApp, setSubmittedApp] = useState(
    initialRoute.appId ? { id: initialRoute.appId, status: "LOADING" } : saved.submittedApp || null
  );

  // Keep API auth scoped to active merchant immediately on load/reload
  useEffect(() => {
    if (selectedMerchantId) {
      api.setActiveMerchant(selectedMerchantId);
    }
  }, [selectedMerchantId]);

  useEffect(() => {
    api.getMerchants().then(setMerchants).catch(console.error);
    api.getSuppliers().then(setSuppliers).catch(console.error);
  }, []);

  // Persist workflow state in sessionStorage so refreshes keep the exact step
  useEffect(() => {
    saveSession({
      loggedInMerchantId,
      selectedMerchantId,
      customOwnFunds,
      extraction,
      affordabilityData,
      optimisation,
      submittedApp,
    });
  }, [loggedInMerchantId, selectedMerchantId, customOwnFunds, extraction, affordabilityData, optimisation, submittedApp]);

  const navigate = useCallback((next, replace = false) => {
    const path = buildPath(next);
    if (window.location.pathname !== path) {
      if (replace) {
        window.history.replaceState(null, "", path);
      } else {
        window.history.pushState(null, "", path);
      }
    }
    setActiveTab(next.activeTab);
    if ("loggedInMerchantId" in next) setLoggedInMerchantId(next.loggedInMerchantId);
    if ("selectedMerchantId" in next) setSelectedMerchantId(next.selectedMerchantId);
    if ("merchantStep" in next) setMerchantStep(next.merchantStep);
  }, []);

  // Support browser back/forward buttons
  useEffect(() => {
    const onPopState = () => {
      const r = parseRoute(window.location.pathname);
      setActiveTab(r.activeTab);
      if (r.activeTab === "copilot") {
        setLoggedInMerchantId(r.loggedIn ? r.merchantId : null);
      }
      if (r.merchantId) {
        api.setActiveMerchant(r.merchantId);
        setSelectedMerchantId(r.merchantId);
      }
      if (r.activeTab === "merchant") {
        setMerchantStep(r.step);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const selectedMerchant = merchants.find((m) => m.id === selectedMerchantId) || merchants[0];
  const effectiveMerchant = selectedMerchant
    ? {
        ...selectedMerchant,
        cash_in_hand: customOwnFunds !== null ? customOwnFunds : selectedMerchant.cash_in_hand,
      }
    : selectedMerchant;

  const resetWorkflow = (nextMerchantId = selectedMerchantId) => {
    setExtraction(null);
    setAffordabilityData(null);
    setOptimisation(null);
    setSubmittedApp(null);
    setCustomOwnFunds(null);
    navigate({
      activeTab: "merchant",
      loggedInMerchantId,
      selectedMerchantId: nextMerchantId,
      merchantStep: 0,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      {/* Compact Ink Masthead */}
      <header className="bg-ink text-surface border-b border-ink sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              navigate({
                activeTab: "copilot",
                loggedInMerchantId: null,
                selectedMerchantId,
                merchantStep,
              })
            }
            className="flex items-center gap-3 text-left min-h-[44px]"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 border border-mint text-mint text-xs font-semibold rounded-[4px] tracking-wider">
              SB
            </span>
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-surface">
              StockBridge
            </h1>
          </button>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-5 sm:gap-7">
            {NAV_ITEMS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() =>
                    navigate({
                      activeTab: tab.id,
                      loggedInMerchantId,
                      selectedMerchantId,
                      merchantStep,
                    })
                  }
                  aria-current={active ? "page" : undefined}
                  className={`min-h-[44px] text-[13px] font-medium border-b-2 px-0.5 ${
                    active
                      ? "text-mint border-mint"
                      : "text-surface/80 border-transparent hover:text-surface hover:border-bluebrand"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content Frame */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
        {activeTab === "merchant" && (
          <div className="space-y-6">
            {/* Simple Context Row */}
            <div className="sb-surface px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <label htmlFor="merchant-select" className="text-xs uppercase tracking-wider text-slatebrand font-medium shrink-0">
                    Merchant
                  </label>
                  <select
                    id="merchant-select"
                    value={selectedMerchantId}
                    onChange={(e) => {
                      api.setActiveMerchant(e.target.value);
                      resetWorkflow(e.target.value);
                    }}
                    className="sb-input px-3 py-2 text-sm font-medium min-w-[220px] max-w-full"
                  >
                    {merchants.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} — {m.business_name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedMerchant && (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slatebrand">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      {selectedMerchant.city}
                    </span>
                    <span className="border-l border-rule pl-3 font-medium text-ink">
                      KYC: {selectedMerchant.kyc_status.replace(/_/g, " ")}
                    </span>
                  </div>
                )}
              </div>

              {effectiveMerchant && (
                <div className="flex items-center gap-2.5 shrink-0">
                  <label htmlFor="own-funds-input" className="text-xs uppercase tracking-wider text-slatebrand font-medium">
                    Available funds (₹)
                  </label>
                  <input
                    id="own-funds-input"
                    type="number"
                    min={0}
                    step={500}
                    value={effectiveMerchant.cash_in_hand}
                    onChange={(e) => setCustomOwnFunds(Math.max(0, Number(e.target.value) || 0))}
                    className="sb-input px-3 py-2 text-sm font-semibold tabular-nums text-right w-36"
                  />
                </div>
              )}
            </div>

            {/* Compact Progress List */}
            <ol aria-label="Workflow progress" className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-rule pb-4">
              {STEPS.map((st, idx) => {
                const isCurrent = merchantStep === idx;
                const isDone = idx < merchantStep;
                const canClick = idx === 0 || (idx === 1 && extraction) || (idx === 2 && affordabilityData);
                return (
                  <li key={st.num} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        canClick &&
                        navigate({
                          activeTab: "merchant",
                          loggedInMerchantId,
                          selectedMerchantId,
                          merchantStep: idx,
                        })
                      }
                      disabled={!canClick}
                      aria-current={isCurrent ? "step" : undefined}
                      className={`inline-flex items-center gap-2 text-[13px] min-h-[36px] ${
                        isCurrent
                          ? "font-semibold text-ink"
                          : isDone
                          ? "font-medium text-slatebrand hover:text-ink"
                          : "font-normal text-slatebrand/60 cursor-not-allowed"
                      }`}
                    >
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
                      ) : isCurrent ? (
                        <span className="w-2.5 h-2.5 bg-ink inline-block" aria-hidden="true" />
                      ) : (
                        <span className="w-2.5 h-2.5 border border-slatebrand/60 inline-block" aria-hidden="true" />
                      )}
                      <span>{st.label}</span>
                    </button>
                    {idx < STEPS.length - 1 && (
                      <span className="text-rule ml-3 hidden sm:inline" aria-hidden="true">
                        —
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>

            {submittedApp ? (
              <div className="sb-surface p-6 sm:p-8 space-y-6">
                <div className="flex items-start gap-3 pb-4 border-b border-ink">
                  <CheckCircle2 className="w-6 h-6 text-ink shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <h2 className="text-2xl font-semibold text-ink">
                      {submittedApp.status === "APPROVED_PENDING_ACCEPTANCE"
                        ? "Pre-qualified terms ready"
                        : "Application submitted for review"}
                    </h2>
                    <p className="text-sm text-slatebrand">
                      Reference <span className="font-semibold text-ink">{submittedApp.id}</span> ·{" "}
                      Simulated lender workflow — final payout requires merchant acceptance of exact terms.
                    </p>
                  </div>
                </div>

                <MerchantTerms applicationId={submittedApp.id} />

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigate({ activeTab: "lender", loggedInMerchantId, selectedMerchantId, merchantStep })}
                    className="sb-btn-primary px-5 text-sm font-medium"
                  >
                    Open lender queue
                  </button>
                  <button
                    type="button"
                    onClick={() => resetWorkflow(selectedMerchantId)}
                    className="sb-btn-secondary px-5 text-sm font-medium"
                  >
                    Start new purchase
                  </button>
                </div>
              </div>
            ) : (
              <>
                {merchantStep === 0 && (
                  <div className="space-y-6">
                    <MerchantInputStep
                      merchantId={selectedMerchantId}
                      suppliers={suppliers}
                      onExtracted={(data) => {
                        setExtraction(data);
                        navigate({
                          activeTab: "merchant",
                          loggedInMerchantId,
                          selectedMerchantId,
                          merchantStep: 1,
                        });
                      }}
                    />
                    <BusinessExpense
                      key={selectedMerchantId}
                      merchantId={selectedMerchantId}
                      onSubmitted={setSubmittedApp}
                    />
                  </div>
                )}
                {merchantStep === 1 && extraction && effectiveMerchant && (
                  <ConsentAnalysisStep
                    merchant={effectiveMerchant}
                    extraction={extraction}
                    onAnalyzed={(affData) => {
                      setAffordabilityData(affData);
                      navigate({
                        activeTab: "merchant",
                        loggedInMerchantId,
                        selectedMerchantId,
                        merchantStep: 2,
                      });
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
              setExtraction(null);
              setAffordabilityData(null);
              setOptimisation(null);
              setSubmittedApp(null);
              setCustomOwnFunds(null);
              navigate({
                activeTab: "copilot",
                loggedInMerchantId: id,
                selectedMerchantId: id,
                merchantStep: 0,
              });
            }}
          />
        )}

        {activeTab === "copilot" && loggedInMerchantId && effectiveMerchant && (
          <VoiceCopilot
            merchant={effectiveMerchant}
            onCashChange={(val) => setCustomOwnFunds(val)}
            onSwitchStore={() =>
              navigate({
                activeTab: "copilot",
                loggedInMerchantId: null,
                selectedMerchantId,
                merchantStep: 0,
              })
            }
            onPlanPurchase={() => {
              setSubmittedApp(null);
              navigate({
                activeTab: "merchant",
                loggedInMerchantId,
                selectedMerchantId,
                merchantStep: 0,
              });
            }}
            onOpenApplication={(appId) => {
              setSubmittedApp({ id: appId, status: "LOADING" });
              navigate({
                activeTab: "merchant",
                loggedInMerchantId,
                selectedMerchantId,
                merchantStep: 0,
                viewAppId: appId,
              });
            }}
            onHandoverToOptimiser={(items) => {
              const totalAmount = items.reduce((s, i) => s + (Number(i.total) || 0), 0);
              const nextExtraction = {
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
              };
              setExtraction(nextExtraction);
              navigate({
                activeTab: "merchant",
                loggedInMerchantId,
                selectedMerchantId,
                merchantStep: 1,
              });
            }}
          />
        )}

        {activeTab === "lender" && <LenderDashboard />}
        {activeTab === "pilot" && <PilotDashboard />}
      </main>

      <footer className="bg-surface border-t border-rule py-4 px-4 sm:px-8 text-center text-xs text-slatebrand">
        StockBridge · Simulated lending, supplier, and payout integrations for demonstration only.
      </footer>
    </div>
  );
}
