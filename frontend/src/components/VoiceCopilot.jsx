import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Mic,
  Send,
  Square,
  Volume2,
} from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const PRICE_SOURCE_LABEL = {
  last_invoice: "Past bill",
  voice_override: "Updated",
  supplier_catalog: "Est. rate",
};

export default function VoiceCopilot({
  merchant,
  onCashChange,
  onSwitchStore,
  onPlanPurchase,
  onOpenApplication,
  onHandoverToOptimiser,
}) {
  const [sessionId, setSessionId] = useState(null);
  const [language, setLanguage] = useState(merchant?.preferred_language === "mr" ? "mr" : "hi");
  const [storeDetail, setStoreDetail] = useState(null);
  const [consentGranted, setConsentGranted] = useState(false);
  const [messages, setMessages] = useState([]);
  const [cards, setCards] = useState({});
  const [reminders, setReminders] = useState([]);
  const [applications, setApplications] = useState([]);
  const [repaymentSummary, setRepaymentSummary] = useState(null);
  const [payingRepay, setPayingRepay] = useState(false);
  const [repayNotice, setRepayNotice] = useState("");
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);
  const greetedMerchantRef = useRef(null);

  useEffect(() => {
    if (!merchant?.id || greetedMerchantRef.current === merchant.id) return;
    greetedMerchantRef.current = merchant.id;
    setSessionId(null);
    setMessages([]);
    setCards({});
    setLanguage(merchant?.preferred_language === "mr" ? "mr" : "hi");
    api
      .getMerchantDetail(merchant.id)
      .then((d) => {
        setStoreDetail(d);
        setConsentGranted(Boolean(d?.consents?.[0]?.granted));
      })
      .catch(() => setStoreDetail(null));
    api.getReminders(merchant.id).then(setReminders).catch(() => setReminders([]));
    api.getMerchantApplications(merchant.id).then(setApplications).catch(() => setApplications([]));
    api.getRepaymentSummary(merchant.id).then(setRepaymentSummary).catch(() => setRepaymentSummary(null));
    sendTurn({ action: "start", text: "Namaste" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchant?.id]);

  const playAudioReply = (audioB64, fallbackText) => {
    if (audioRef.current) audioRef.current.pause();
    if (audioB64) {
      const audio = new Audio(`data:audio/mpeg;base64,${audioB64}`);
      audioRef.current = audio;
      setSpeaking(true);
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      audio.play().catch(() => setSpeaking(false));
      return;
    }
    if ("speechSynthesis" in window && fallbackText) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(fallbackText);
      utter.lang = language === "mr" ? "mr-IN" : "hi-IN";
      utter.rate = 1.0;
      setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utter);
    }
  };

  const sendTurn = async (payload, silentUserBubble = false) => {
    if (!merchant?.id) return;
    setError("");
    setLoading(true);
    try {
      const res = await api.agentTurn({
        merchant_id: merchant.id,
        session_id: sessionId,
        language,
        own_funds: merchant.cash_in_hand,
        ...payload,
      });
      setSessionId(res.session_id);
      setConsentGranted(Boolean(res.consent_granted));
      if (res.consent_granted && !storeDetail?.recent_qr_transactions?.length) {
        api.getMerchantDetail(merchant.id).then(setStoreDetail).catch(() => {});
      }
      setCards((prev) => ({ ...prev, ...res.cards }));
      if (res.cards?.reminders) setReminders(res.cards.reminders);
      setMessages((prev) => [
        ...prev,
        ...(!silentUserBubble && res.transcript ? [{ role: "merchant", text: res.transcript }] : []),
        { role: "agent", text: res.reply_text, audioB64: res.reply_audio_b64 },
      ]);
      playAudioReply(res.reply_audio_b64, res.reply_text);
    } catch (err) {
      setError(err.message || "Could not reach assistant. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCalculateBudget = () => {
    sendTurn({
      consent_granted: true,
      own_funds: merchant.cash_in_hand,
      text: `Mere paas ${formatINR(merchant.cash_in_hand)} cash hai, safe budget batao`,
    });
  };

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const audioB64 = await blobToBase64(blob);
        sendTurn({ audio_base64: audioB64, mime_type: "audio/webm" });
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setError("Microphone access unavailable. Type your message or use a quick option.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && recording) {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const handleSendText = (e) => {
    e.preventDefault();
    const txt = inputText.trim();
    if (!txt || loading) return;
    setInputText("");
    sendTurn({ text: txt });
  };

  const recentQr = (storeDetail?.recent_qr_transactions || []).slice(-12);
  const maxQr = Math.max(1, ...recentQr.map((q) => Number(q.inflow_amount) || 0));

  const stockList = cards.stock_list || [];
  const estTotal = stockList.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
  const safeLimit = Number(cards.affordability?.recommended_safe_loan || 0);
  const ownCash = Number(merchant?.cash_in_hand || 0);
  const totalBudget = ownCash + safeLimit;
  const opt = cards.optimisation;
  const needsLoan = opt ? opt.optimised_loan > 0 : estTotal > ownCash;
  const latestAgentMsg = messages.filter((m) => m.role === "agent").slice(-1)[0];

  const whatsappText = encodeURIComponent(
    `Namaste! ${merchant?.business_name} order list:\n` +
      stockList.map((i) => `- ${i.name}: ${i.qty} ${i.unit || "units"} (~${formatINR(i.unit_price)})`).join("\n") +
      `\nEstimated Total: ${formatINR(estTotal)}. Please share final bill.`
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="sb-surface p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onSwitchStore}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-bluebrand hover:text-ink"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            All demo stores
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl sm:text-[28px] font-bold leading-tight text-ink">
              {merchant.business_name}
            </h2>
            {cards.trigger?.festival_name && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-mint text-ink text-xs font-semibold border border-sky-200">
                {cards.trigger.festival_name} in {cards.trigger.days_until} days
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slatebrand">
            {merchant.name} · {merchant.city}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label htmlFor="home-lang" className="text-xs font-semibold text-slatebrand">
            Language
          </label>
          <select
            id="home-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="sb-input px-3 py-2 text-xs font-semibold"
          >
            <option value="hi">Hinglish / Hindi</option>
            <option value="mr">Marathi</option>
          </select>
        </div>
      </div>

      {/* Quick Page Links Bar */}
      <nav aria-label="Store sections" className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={onPlanPurchase}
          className="sb-btn-primary px-3.5 py-2 min-h-[36px] text-xs inline-flex items-center gap-1.5"
        >
          + Plan new purchase
        </button>
        <a
          href="#store-applications"
          className="px-3 py-2 rounded-lg bg-surface border border-rule text-slatebrand hover:text-ink hover:border-ink font-medium"
        >
          Active applications ({applications.length})
        </a>
        <a
          href="#store-repayments"
          className="px-3 py-2 rounded-lg bg-surface border border-rule text-slatebrand hover:text-ink hover:border-ink font-medium"
        >
          Repayments
        </a>
        <a
          href="#store-documents"
          className="px-3 py-2 rounded-lg bg-surface border border-rule text-slatebrand hover:text-ink hover:border-ink font-medium"
        >
          Documents (&lt; ₹50k)
        </a>
        <a
          href="#store-reminders"
          className="px-3 py-2 rounded-lg bg-surface border border-rule text-slatebrand hover:text-ink hover:border-ink font-medium"
        >
          Reminders ({reminders.length})
        </a>
      </nav>

      {/* Soundbox Greeting Banner */}
      <section
        aria-label="Voice greeting"
        className="sb-surface p-5 bg-gradient-to-r from-[#F0FAFF] to-white border-l-4 border-l-bluebrand flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="space-y-1 min-w-0">
          <p className="text-xs uppercase tracking-wider text-ink font-bold inline-flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 text-bluebrand" aria-hidden="true" />
            Paytm Soundbox Alert {speaking ? "· Speaking..." : ""}
          </p>
          <p className="text-sm sm:text-base text-slate-800 leading-relaxed font-medium">
            {latestAgentMsg?.text || "Preparing festival greeting..."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => latestAgentMsg && playAudioReply(latestAgentMsg.audioB64, latestAgentMsg.text)}
          disabled={!latestAgentMsg}
          className="sb-btn-secondary px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Volume2 className="w-4 h-4 text-bluebrand" aria-hidden="true" />
          {speaking ? "Playing..." : "Listen"}
        </button>
      </section>

      {/* Main 2/3 Stock & Chat + 1/3 Mint Financing Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 cols: Order Table + Voice Assistant */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* Active & Past Applications */}
          <section id="store-applications" aria-label="Active applications" className="sb-surface overflow-hidden">
            <div className="px-5 py-4 border-b border-rule flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-ink">
                Applications ({applications.length})
              </h3>
              <button
                type="button"
                onClick={onPlanPurchase}
                className="text-xs font-semibold text-ink underline hover:text-slatebrand"
              >
                + New purchase
              </button>
            </div>
            {applications.length === 0 ? (
              <p className="p-5 text-xs text-slatebrand">
                No credit applications yet for this store. Use the restock plan or &ldquo;New purchase&rdquo; to apply.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">Reference</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Loan</th>
                      <th className="py-2.5 px-5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {applications.map((app) => (
                      <tr key={app.id}>
                        <td className="py-3 px-5">
                          <div className="font-semibold text-ink">{app.id}</div>
                          <div className="text-xs text-slatebrand">
                            {app.product_type === "business_expense"
                              ? app.purpose || "Business expense"
                              : app.invoice_number || "Inventory order"}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-semibold">
                          <span className="inline-flex px-2.5 py-1 rounded-full bg-mint text-ink border border-sky-200 text-[11px] uppercase">
                            {app.status.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-ink">
                          {formatINR(app.optimised_loan)}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenApplication(app.id)}
                            className="text-xs font-semibold text-ink underline hover:text-slatebrand whitespace-nowrap"
                          >
                            View terms
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Estimated Stock List Ledger */}
          {stockList.length > 0 && (
            <section aria-label="Suggested stock list" className="sb-surface overflow-hidden">
              <div className="px-5 py-4 border-b border-rule flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold text-ink">
                  Suggested restock list
                </h3>
                <span className="text-xs text-slatebrand">
                  Estimated from past bills &amp; supplier rate card
                </span>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-paper border-b border-rule text-xs uppercase tracking-wider text-slatebrand">
                    <tr>
                      <th className="py-3 px-5 font-medium">Product</th>
                      <th className="py-3 px-3 font-medium">Source</th>
                      <th className="py-3 px-3 font-medium text-right">Qty</th>
                      <th className="py-3 px-3 font-medium text-right">Unit price</th>
                      <th className="py-3 px-5 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {stockList.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3.5 px-5 font-medium text-ink">{item.name}</td>
                        <td className="py-3.5 px-3 text-xs text-slatebrand">
                          {PRICE_SOURCE_LABEL[item.price_source] || "Est. rate"}
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums text-slatebrand">{item.qty}</td>
                        <td className="py-3.5 px-3 text-right tabular-nums text-slatebrand">
                          {formatINR(item.unit_price)}
                        </td>
                        <td className="py-3.5 px-5 text-right tabular-nums font-medium text-ink">
                          {formatINR(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-ink bg-paper">
                      <td colSpan={4} className="py-3.5 px-5 text-xs uppercase tracking-wider font-semibold text-ink">
                        Estimated subtotal
                      </td>
                      <td className="py-3.5 px-5 text-right tabular-nums text-base font-semibold text-ink">
                        {formatINR(estTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Mobile Item Groups */}
              <div className="md:hidden divide-y divide-rule">
                {stockList.map((item) => (
                  <div key={item.id} className="p-4 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-ink text-sm">{item.name}</span>
                      <span className="font-semibold text-ink text-sm tabular-nums shrink-0">
                        {formatINR(item.total)}
                      </span>
                    </div>
                    <div className="text-xs text-slatebrand tabular-nums">
                      {item.qty} × {formatINR(item.unit_price)} · {PRICE_SOURCE_LABEL[item.price_source] || "Est. rate"}
                    </div>
                  </div>
                ))}
                <div className="p-4 bg-paper border-t-2 border-ink flex justify-between items-center">
                  <span className="text-xs uppercase tracking-wider font-semibold text-ink">Estimated subtotal</span>
                  <span className="text-base font-semibold text-ink tabular-nums">{formatINR(estTotal)}</span>
                </div>
              </div>
            </section>
          )}

          {/* Voice & Text Assistant */}
          <section aria-label="Voice assistant" className="sb-surface p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
              <h3 className="text-lg font-semibold text-ink">Assistant conversation</h3>
              <span className="text-xs text-slatebrand">Speak or type to update quantities or rates</span>
            </div>

            <div className="space-y-3 max-h-[280px] overflow-y-auto pr-1" aria-live="polite">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 rounded-2xl text-sm leading-relaxed ${
                    m.role === "merchant"
                      ? "bg-ink text-white ml-8 sm:ml-14 shadow-sm"
                      : "bg-paper border border-rule mr-8 sm:mr-14 text-slate-800"
                  }`}
                >
                  <p
                    className={`text-[11px] uppercase tracking-wider font-semibold mb-1 ${
                      m.role === "merchant" ? "text-bluebrand" : "text-slatebrand"
                    }`}
                  >
                    {m.role === "merchant" ? "You" : "StockBridge Copilot"}
                  </p>
                  <p>{m.text}</p>
                </div>
              ))}
              {loading && (
                <p className="text-xs text-slatebrand animate-pulse" role="status">
                  Checking figures...
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                { label: "Kitna maal le sakta hoon?", fn: () => sendTurn({ text: "Kitna maal le sakta hoon?" }) },
                { label: "Set reminders", fn: () => sendTurn({ action: "confirm_reminder", text: "Haan reminder set karo" }) },
                { label: "Slow-day scenario", fn: () => sendTurn({ action: "slow_day_sim", text: "Aaj sales kam hui hai" }) },
              ].map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={q.fn}
                  disabled={loading}
                  className="px-3.5 py-1.5 rounded-full bg-paper border border-rule hover:border-bluebrand hover:bg-mint/60 text-ink text-xs font-semibold transition"
                >
                  {q.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSendText} className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={recording ? stopRecording : startRecording}
                disabled={loading}
                className={`${
                  recording
                    ? "bg-rose-600 text-white border border-rose-600 rounded-lg min-h-[44px] animate-pulse"
                    : "sb-btn-secondary"
                } px-4 text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0`}
              >
                {recording ? <Square className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5 text-bluebrand" aria-hidden="true" />}
                {recording ? "Stop" : "Speak"}
              </button>
              <label htmlFor="copilot-input" className="sr-only">
                Message the assistant
              </label>
              <input
                id="copilot-input"
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="e.g. 10 kilo til, gud 60 rupaye"
                className="sb-input flex-1 px-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={loading || !inputText.trim()}
                className="sb-btn-primary px-4 inline-flex items-center justify-center gap-1.5 text-xs font-semibold shrink-0"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                Send
              </button>
            </form>
            {error && (
              <p role="alert" className="sb-alert p-3 text-xs">
                {error}
              </p>
            )}
          </section>

          {/* Reminders */}
          <section id="store-reminders" aria-label="Reminders" className="sb-surface p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-ink inline-flex items-center gap-2">
                <Bell className="w-4 h-4 text-slatebrand" aria-hidden="true" />
                Reminders
              </h3>
              {reminders.length === 0 && (
                <button
                  type="button"
                  onClick={() => sendTurn({ action: "confirm_reminder", text: "Haan reminder set karo" })}
                  className="text-xs font-semibold text-ink underline hover:text-slatebrand min-h-[36px]"
                >
                  Set 4-step ladder
                </button>
              )}
            </div>
            {reminders.length === 0 ? (
              <p className="text-xs text-slatebrand leading-relaxed">
                No reminders set yet. Schedule planning, order cutoff, top-up, and post-festival check-in alerts.
              </p>
            ) : (
              <div className="divide-y divide-rule">
                {reminders.slice(0, 4).map((r) => (
                  <div key={r.id} className="py-2.5 flex items-start gap-2.5 text-xs">
                    <Check className="w-3.5 h-3.5 text-ink shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-semibold text-ink">{r.stage}</span>
                      <span className="text-slatebrand"> · {r.due_date}</span>
                      <p className="text-slatebrand mt-0.5">{r.message}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 4 cols: Mint Financing Summary */}
        <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
          <div className="sb-summary p-6 space-y-5">
            <div className="space-y-2">
              <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
                Available safe loan
              </p>
              <div className="text-[32px] sm:text-[36px] font-semibold leading-tight text-ink tabular-nums">
                {cards.affordability ? formatINR(safeLimit) : "Check QR"}
              </div>
              <p className="text-xs text-slatebrand">
                Score: <strong className="text-ink">{merchant.credit_score || 710}/900</strong> ·{" "}
                {(merchant.credit_score || 710) >= 720 ? "Low risk" : (merchant.credit_score || 710) >= 680 ? "Moderate risk" : "Higher risk"}
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="store-cash-input" className="block text-xs uppercase tracking-wider text-ink font-medium">
                Available cash (₹)
              </label>
              <input
                id="store-cash-input"
                type="number"
                min={0}
                step={500}
                value={merchant.cash_in_hand}
                onChange={(e) => onCashChange(Math.max(0, Number(e.target.value) || 0))}
                className="sb-input w-full px-3 text-base font-semibold tabular-nums text-right"
              />
              <button
                type="button"
                onClick={handleCalculateBudget}
                disabled={loading}
                className="sb-btn-secondary w-full text-xs font-semibold"
              >
                {consentGranted ? "Recalculate 60d budget" : "Allow QR check & calculate"}
              </button>
            </div>

            <dl className="space-y-2.5 text-sm border-t border-ink/20 pt-4">
              <div className="flex justify-between gap-2">
                <dt className="text-slatebrand">Your contribution</dt>
                <dd className="tabular-nums font-medium text-ink">{formatINR(ownCash)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slatebrand">Safe credit limit</dt>
                <dd className="tabular-nums font-medium text-ink">
                  {cards.affordability ? formatINR(safeLimit) : "Pending consent"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-t-2 border-ink pt-3">
                <dt className="font-semibold text-ink">Total safe budget</dt>
                <dd className="tabular-nums font-semibold text-ink">
                  {cards.affordability ? formatINR(totalBudget) : "—"}
                </dd>
              </div>
            </dl>

            {recentQr.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] uppercase tracking-wider text-slatebrand">
                  Recent daily QR inflows
                </p>
                <div className="flex items-end gap-1 h-10">
                  {recentQr.map((q, i) => (
                    <div
                      key={q.tx_date || i}
                      title={`${q.tx_date}: ${formatINR(q.inflow_amount)}`}
                      style={{ height: `${Math.max(18, Math.round((q.inflow_amount / maxQr) * 100))}%` }}
                      className={`flex-1 ${i === recentQr.length - 1 ? "bg-ink" : "bg-bluebrand"}`}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              {!needsLoan && (
                <p className="text-xs font-medium text-ink border border-ink/40 p-2.5 rounded-[4px] bg-surface/60">
                  No financing needed — your cash covers this order.
                </p>
              )}

              {needsLoan && stockList.length > 0 && (
                <button
                  type="button"
                  onClick={() => onHandoverToOptimiser(stockList, cards.trigger?.festival_name)}
                  className="sb-btn-primary w-full inline-flex items-center justify-center gap-2 text-sm font-medium"
                >
                  Review financing
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              )}

              {stockList.length > 0 && (
                <a
                  href={`https://wa.me/?text=${whatsappText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="sb-btn-secondary w-full inline-flex items-center justify-center gap-2 text-xs font-semibold"
                >
                  Share list on WhatsApp
                </a>
              )}
            </div>

            <p className="text-[11px] text-slatebrand leading-relaxed">
              Simulated credit assessment. Final invoice rates &amp; NBFC terms require merchant confirmation.
            </p>
          </div>
          <div id="store-repayments" className="sb-surface p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs uppercase tracking-wider font-bold text-ink">
                My repayments
              </h3>
              {repaymentSummary?.has_active_loan && (
                <span className="px-2 py-0.5 rounded-full bg-mint text-ink font-semibold text-[11px]">
                  {repaymentSummary.paid_count}/{repaymentSummary.total_count} paid
                </span>
              )}
            </div>
            {repaymentSummary?.has_active_loan ? (
              <div className="space-y-3">
                <dl className="space-y-1.5 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slatebrand">Already repaid</dt>
                    <dd className="font-semibold text-emerald-700">{formatINR(repaymentSummary.amount_repaid)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slatebrand">Remaining balance</dt>
                    <dd className="font-semibold text-ink">{formatINR(repaymentSummary.remaining_balance)}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-rule pt-1.5">
                    <dt className="text-slatebrand">Total repayable</dt>
                    <dd className="font-semibold text-ink">{formatINR(repaymentSummary.total_repayable)}</dd>
                  </div>
                </dl>
                <div className="h-2.5 w-full bg-paper rounded-full overflow-hidden border border-rule">
                  <div
                    className="h-full bg-bluebrand transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((repaymentSummary.amount_repaid / Math.max(1, repaymentSummary.total_repayable)) * 100))}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-slatebrand">
                  {repaymentSummary.next_due_date
                    ? `Next due ${repaymentSummary.next_due_date} (${formatINR(repaymentSummary.next_due_amount)})`
                    : "Fully repaid — eligible for higher next-season limit!"}
                </p>
                {(() => {
                  const nextPending = (repaymentSummary.schedule || []).find((r) => r.status !== "PAID");
                  if (!nextPending) return null;
                  return (
                    <button
                      type="button"
                      disabled={payingRepay}
                      onClick={async () => {
                        setPayingRepay(true);
                        setRepayNotice("");
                        try {
                          await api.simulateRepayment(nextPending.id);
                          const [sum, apps] = await Promise.all([
                            api.getRepaymentSummary(merchant.id),
                            api.getMerchantApplications(merchant.id),
                          ]);
                          setRepaymentSummary(sum);
                          setApplications(apps);
                          setRepayNotice(`Paid ${formatINR(nextPending.amount_due)} towards ${nextPending.due_date}.`);
                        } catch (err) {
                          setError(err.message);
                        } finally {
                          setPayingRepay(false);
                        }
                      }}
                      className="sb-btn-primary w-full text-xs font-semibold min-h-[38px]"
                    >
                      {payingRepay ? "Recording payment..." : `Pay next installment (${formatINR(nextPending.amount_due)})`}
                    </button>
                  );
                })()}
                {repayNotice && (
                  <p role="status" className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                    {repayNotice}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-slatebrand leading-relaxed">
                No active loan right now. Any new loan shows repaid vs remaining balance here.
              </p>
            )}
            {repaymentSummary?.has_active_loan && (
              <div className="pt-2 border-t border-rule space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-ink">Next-season graduation</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      repaymentSummary.paid_count >= 3 || repaymentSummary.remaining_balance === 0
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-paper text-slatebrand border border-rule"
                    }`}
                  >
                    {repaymentSummary.paid_count >= 3 || repaymentSummary.remaining_balance === 0
                      ? "+15% limit unlocked"
                      : `${Math.max(0, 3 - (repaymentSummary.paid_count || 0))} more payments to unlock`}
                  </span>
                </div>
                <p className="text-[11px] text-slatebrand leading-relaxed">
                  {repaymentSummary.paid_count >= 3 || repaymentSummary.remaining_balance === 0
                    ? `On-time track record! Eligible for up to ${formatINR(Math.round((repaymentSummary.sanctioned_amount || safeLimit || 18000) * 1.15))} next cycle.`
                    : "Pay 3 consecutive installments on time to graduate your safe limit by +15%."}
                </p>
              </div>
            )}
          </div>

          <div id="store-documents" className="sb-surface p-5 space-y-2.5 text-xs">
            <h3 className="text-xs uppercase tracking-wider font-semibold text-ink">
              Paperless documents (&lt; ₹50k)
            </h3>
            <ul className="space-y-1.5 text-slatebrand">
              <li className="flex items-center gap-2 text-ink">
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                PAN &amp; Aadhaar e-KYC ({merchant.kyc_status === "VERIFIED" ? "verified" : "pending"})
              </li>
              <li className="flex items-center gap-2 text-ink">
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Paytm settlement bank linked
              </li>
              <li className="flex items-center gap-2">
                <Check className={`w-3.5 h-3.5 shrink-0 ${consentGranted ? "text-ink" : "text-rule"}`} aria-hidden="true" />
                60-day QR consent ({consentGranted ? "granted" : "tap above"})
              </li>
              <li className="text-[11px] pt-1 border-t border-rule">
                Wholesaler bill: optional (no CSV upload required).
              </li>
            </ul>
            {consentGranted && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.recordConsent({
                      merchant_id: merchant.id,
                      scope: "PAYTM_UPI_QR_HISTORY_60D",
                      granted: false,
                    });
                    setConsentGranted(false);
                    setCards((prev) => ({ ...prev, affordability: null }));
                    setRepayNotice("DPDP consent withdrawn. 60-day QR analysis paused.");
                  } catch (err) {
                    setError(err.message);
                  }
                }}
                className="w-full mt-2 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
              >
                Withdraw QR consent (DPDP)
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
