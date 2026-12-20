import { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Volume2,
  Send,
  BellRing,
  ShoppingBag,
  MessageCircle,
  ArrowRight,
  CheckCircle2,
  Wallet,
  ArrowLeft,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import { api } from "../api";

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const PRICE_BADGE = {
  last_invoice: { label: "Past bill", cls: "bg-emerald-50 text-emerald-700" },
  voice_override: { label: "Updated", cls: "bg-amber-50 text-amber-700" },
  supplier_catalog: { label: "Est. rate", cls: "bg-slate-100 text-slate-600" },
};

export default function VoiceCopilot({
  merchant,
  onCashChange,
  onSwitchStore,
  onHandoverToOptimiser,
}) {
  const [sessionId, setSessionId] = useState(null);
  const [language, setLanguage] = useState(merchant?.preferred_language === "mr" ? "mr" : "hi");
  const [storeDetail, setStoreDetail] = useState(null);
  const [consentGranted, setConsentGranted] = useState(false);
  const [messages, setMessages] = useState([]);
  const [cards, setCards] = useState({});
  const [reminders, setReminders] = useState([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);

  useEffect(() => {
    if (!merchant?.id) return;
    setSessionId(null);
    setMessages([]);
    setCards({});
    setLanguage(merchant?.preferred_language === "mr" ? "mr" : "hi");
    api.getMerchantDetail(merchant.id).then((d) => {
      setStoreDetail(d);
      setConsentGranted(Boolean(d?.consents?.[0]?.granted));
    }).catch(() => setStoreDetail(null));
    api.getReminders(merchant.id).then(setReminders).catch(() => setReminders([]));
    sendTurn({ action: "start", text: "Namaste" }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchant?.id]);

  const playAudioReply = (audioB64, fallbackText) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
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
      utter.rate = 1.02;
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
      if (res.consent_granted && !(storeDetail?.recent_qr_transactions?.length)) {
        api.getMerchantDetail(merchant.id).then(setStoreDetail).catch(() => {});
      }
      setCards((prev) => ({ ...prev, ...res.cards }));
      if (res.cards?.reminders) {
        setReminders(res.cards.reminders);
      }
      setMessages((prev) => [
        ...prev,
        ...(!silentUserBubble && res.transcript
          ? [{ role: "merchant", text: res.transcript }]
          : []),
        {
          role: "agent",
          text: res.reply_text,
          audioB64: res.reply_audio_b64,
        },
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
      text: `Mere paas ₹${merchant.cash_in_hand} cash hai, safe budget batao`,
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
      setError("Mic access blocked. You can type or tap a quick button instead.");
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

  const recentQr = (storeDetail?.recent_qr_transactions || []).slice(-10);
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
      stockList.map((i) => `- ${i.name}: ${i.qty} ${i.unit || "units"} (~₹${i.unit_price})`).join("\n") +
      `\nEst. Total: ₹${estTotal.toLocaleString("en-IN")}. Please share final bill.`
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-8">
      {/* Top Bar: Store Name + Switch + Language */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onSwitchStore}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Stores
          </button>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 leading-tight">
              {merchant.business_name}
            </h2>
            <p className="text-xs text-slate-500">
              {merchant.name} • {merchant.city}
              {cards.trigger?.festival_name ? ` • ${cards.trigger.festival_name} in ${cards.trigger.days_until} days` : ""}
            </p>
          </div>
        </div>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#00BAF2]/40"
        >
          <option value="hi">Hinglish / Hindi</option>
          <option value="mr">Marathi</option>
        </select>
      </div>

      {/* Soundbox Greeting Strip (clean & prominent) */}
      <div className="bg-gradient-to-r from-[#002970] to-[#0057B8] rounded-3xl p-5 sm:p-6 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <div
            className={`w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 ${
              speaking ? "animate-pulse ring-4 ring-[#00BAF2]/50" : ""
            }`}
          >
            <Volume2 className="w-6 h-6 text-[#00BAF2]" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-sky-200">
              Paytm Soundbox {speaking ? "• Speaking now" : "• Voice Assistant"}
            </div>
            <p className="text-sm sm:text-base font-medium leading-relaxed text-white">
              {latestAgentMsg?.text || "Preparing your festival greeting..."}
            </p>
          </div>
        </div>
        <button
          onClick={() => latestAgentMsg && playAudioReply(latestAgentMsg.audioB64, latestAgentMsg.text)}
          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#002970] text-xs font-bold hover:bg-sky-50 transition"
        >
          <Volume2 className="w-4 h-4" />
          Listen Again
        </button>
      </div>

      {/* Step 1: Cash Input + Safe Budget Result */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <label className="block text-sm font-bold text-slate-900">
              How much cash do you have right now?
            </label>
            <p className="text-xs text-slate-500">
              We combine your cash with a safe limit from your last 60 days of Paytm QR sales.
            </p>
            <div className="relative max-w-xs pt-1">
              <Wallet className="w-4 h-4 text-[#00BAF2] absolute left-3.5 top-[calc(50%+2px)] -translate-y-1/2" />
              <span className="absolute left-9 top-[calc(50%+2px)] -translate-y-1/2 text-base font-bold text-slate-400">
                ₹
              </span>
              <input
                type="number"
                min={0}
                step={500}
                value={merchant.cash_in_hand}
                onChange={(e) => onCashChange(Math.max(0, Number(e.target.value) || 0))}
                className="w-full pl-14 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-lg font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#00BAF2]/40 focus:bg-white"
              />
            </div>
          </div>

          <button
            onClick={handleCalculateBudget}
            disabled={loading}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#002970] hover:bg-[#001F54] text-white text-sm font-bold shadow-sm transition disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4 text-[#00BAF2]" />
            {consentGranted ? "Update Safe Budget" : "Allow QR & Check Budget"}
          </button>
        </div>

        {/* Clean Budget Numbers + Mini QR Bars */}
        {cards.affordability && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-8 grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
                <div className="text-[11px] font-medium text-slate-500">Your Cash</div>
                <div className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5">
                  ₹{ownCash.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200/70">
                <div className="text-[11px] font-medium text-[#002970]">Safe Extra Limit</div>
                <div className="text-lg sm:text-xl font-extrabold text-[#002970] mt-0.5">
                  ₹{safeLimit.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/70">
                <div className="text-[11px] font-medium text-emerald-700">Total Safe Budget</div>
                <div className="text-lg sm:text-xl font-extrabold text-emerald-700 mt-0.5">
                  ₹{totalBudget.toLocaleString("en-IN")}
                </div>
              </div>
            </div>
            <div className="md:col-span-4 bg-slate-50 rounded-2xl p-3 border border-slate-200/70">
              <div className="text-[11px] font-semibold text-slate-600 mb-2">
                Recent daily QR sales
              </div>
              <div className="flex items-end gap-1.5 h-10">
                {recentQr.length > 0 ? (
                  recentQr.map((q, i) => (
                    <div
                      key={q.tx_date || i}
                      title={`${q.tx_date}: ₹${q.inflow_amount}`}
                      style={{ height: `${Math.max(20, Math.round((q.inflow_amount / maxQr) * 100))}%` }}
                      className={`flex-1 rounded-t ${
                        i === recentQr.length - 1 ? "bg-[#00BAF2]" : "bg-[#002970]/25"
                      }`}
                    />
                  ))
                ) : (
                  <div className="text-[11px] text-slate-400">60-day history verified</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Clean 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Simple Voice Chat */}
        <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Ask Your Assistant</h3>
            <p className="text-xs text-slate-500">Speak or type to change items, prices, or reminders.</p>
          </div>

          <div className="p-5 space-y-3 flex-1 max-h-[300px] overflow-y-auto bg-slate-50/40">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === "merchant" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === "merchant"
                      ? "bg-[#002970] text-white rounded-br-sm"
                      : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm shadow-2xs"
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {loading && <div className="text-xs text-slate-400 italic">Thinking...</div>}
          </div>

          {/* 3 simple quick buttons */}
          <div className="px-4 py-2.5 border-t border-slate-100 bg-white flex flex-wrap gap-2">
            {[
              { label: "Kitna maal le sakta hoon?", action: () => sendTurn({ text: "Kitna maal le sakta hoon?" }) },
              { label: "Set reminders", action: () => sendTurn({ action: "confirm_reminder", text: "Haan reminder set karo" }) },
              { label: "Slow-day safety", action: () => sendTurn({ action: "slow_day_sim", text: "Aaj sales kam hui hai" }), icon: TrendingDown },
            ].map((q) => (
              <button
                key={q.label}
                onClick={q.action}
                disabled={loading}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-sky-50 hover:text-[#002970] text-slate-700 text-xs font-medium transition"
              >
                {q.icon && <q.icon className="w-3 h-3" />}
                {q.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSendText} className="p-4 border-t border-slate-200 bg-white flex items-center gap-2">
            <button
              type="button"
              onClick={recording ? stopRecording : startRecording}
              disabled={loading}
              className={`shrink-0 px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 transition ${
                recording
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-[#00BAF2]/15 text-[#002970] hover:bg-[#00BAF2]/25"
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {recording ? "Stop" : "Speak"}
            </button>
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="e.g. 10 kilo til, gud 60 rupaye"
              className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00BAF2]/40"
            />
            <button
              type="submit"
              disabled={loading || !inputText.trim()}
              className="shrink-0 p-2.5 rounded-2xl bg-[#002970] text-white hover:bg-[#001F54] disabled:opacity-40 transition"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          {error && <div className="px-4 pb-3 text-xs text-rose-600">{error}</div>}
        </div>

        {/* Right: Simple Shopping List + Reminders */}
        <div className="lg:col-span-6 space-y-5">
          {stockList.length > 0 && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#002970]" />
                  <h3 className="text-sm font-bold text-slate-900">Your Shopping List</h3>
                </div>
                <span className="text-sm font-extrabold text-[#002970]">
                  ₹{estTotal.toLocaleString("en-IN")}
                </span>
              </div>

              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {stockList.map((item) => {
                  const badge = PRICE_BADGE[item.price_source] || PRICE_BADGE.supplier_catalog;
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{item.name}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                          <span>
                            {item.qty} × ₹{item.unit_price}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                      </div>
                      <div className="font-bold text-slate-900 shrink-0">
                        ₹{Number(item.total).toLocaleString("en-IN")}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!needsLoan && (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 text-center">
                  No loan needed — your cash covers this order!
                </div>
              )}

              <div className={`grid gap-2.5 ${needsLoan ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                <a
                  href={`https://wa.me/?text=${whatsappText}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  Order on WhatsApp
                </a>
                {needsLoan && (
                  <button
                    onClick={() => onHandoverToOptimiser(stockList, cards.trigger?.festival_name)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl bg-[#002970] hover:bg-[#001F54] text-white text-xs font-bold transition"
                  >
                    Get Bill & Loan Terms
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-500" />
                Reminders
              </h3>
              {reminders.length === 0 && (
                <button
                  onClick={() => sendTurn({ action: "confirm_reminder", text: "Haan reminder set karo" })}
                  className="text-xs font-bold text-[#002970] hover:underline"
                >
                  + Turn on reminders
                </button>
              )}
            </div>
            {reminders.length === 0 ? (
              <p className="text-xs text-slate-500">
                Get timely alerts to plan, order before cutoff, and check in after the festival.
              </p>
            ) : (
              <div className="space-y-2">
                {reminders.slice(0, 4).map((r) => (
                  <div key={r.id} className="flex items-start gap-2.5 p-2.5 rounded-2xl bg-amber-50/60 border border-amber-100 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-slate-800">{r.due_date}</div>
                      <div className="text-slate-600">{r.message}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
