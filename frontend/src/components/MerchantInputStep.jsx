import { useEffect, useRef, useState } from "react";
import { CalendarClock, Camera, FileText, Loader2, Mic, Square, Upload } from "lucide-react";
import { api } from "../api";
import { formatINR } from "../utils/format";

const VOICE_PRESETS = {
  hi: "10 bori chawal 1200 rupaye, 5 tin tel 2000 rupaye, 12 pack namkeen biscuit 500 rupaye aur 7 pack festival dry fruit 1000 rupaye chahiye",
  mr: "10 bori tandul 1200 rupaye, 5 dabbe tel 2000 rupaye, 12 pack chaha biscuit 500 rupaye ani 7 festival dry fruit 1000 rupaye",
  ta: "10 bag rice 1200, 5 tin oil 2000, 12 biscuit packs 500, 7 festival dry fruit 1000",
};

export default function MerchantInputStep({ merchantId = "M-RAMESH-001", suppliers, onExtracted }) {
  const [mode, setMode] = useState("preset"); // preset | invoice | voice
  const [supplierId, setSupplierId] = useState("SUP-001");
  const [presetId, setPresetId] = useState("ramesh_festival");
  const [recentOrder, setRecentOrder] = useState(null);
  const [trigger, setTrigger] = useState(null);
  const [rawText, setRawText] = useState(
    "Toor Dal & Basmati Rice | 10 | 1200\nFortune Sunflower Oil 15L | 5 | 2000\nBiscuits & Namkeen | 12 | 500\nFestival Dry Fruit Hampers | 7 | 1000"
  );
  const [selectedFile, setSelectedFile] = useState("");
  const [language, setLanguage] = useState("hi");
  const [voiceText, setVoiceText] = useState(VOICE_PRESETS.hi);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.recentOrder(merchantId).then((order) => { if (!cancelled) setRecentOrder(order); }).catch(() => {});
    api.getTrigger(merchantId)
      .then((data) => { if (!cancelled) setTrigger(data); })
      .catch(() => { if (!cancelled) setTrigger(null); });
    return () => { cancelled = true; };
  }, [merchantId]);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const handleImageUpload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5 MB.");
      return;
    }
    setSelectedFile(file.name);
    setLoading(true);
    setError("");
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const data = await api.extractInvoiceImage({
        merchant_id: merchantId,
        supplier_id: supplierId,
        language,
        image_base64: base64,
        mime_type: file.type || "image/jpeg",
      });
      onExtracted(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceRecord = async () => {
    if (listening && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setListening(false);
      return;
    }

    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        audioChunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
          setLoading(true);
          setError("");
          try {
            const base64 = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
            const data = await api.extractInvoiceAudio({
              merchant_id: merchantId,
              supplier_id: supplierId,
              language,
              audio_base64: base64,
              mime_type: blob.type || "audio/webm",
            });
            onExtracted(data);
          } catch (err) {
            setError(err.message);
          } finally {
            setLoading(false);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setListening(true);
        return;
      } catch {
        setError("Microphone unavailable or blocked — type your order or pick a Hindi/Marathi sample below.");
      }
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice recording is not supported in this browser — type your order or pick a sample below.");
      setVoiceText(VOICE_PRESETS[language] || VOICE_PRESETS.hi);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = language === "hi" ? "hi-IN" : language === "mr" ? "mr-IN" : language === "ta" ? "ta-IN" : "en-IN";
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) setVoiceText(transcript);
    };
    rec.start();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const payload = {
        merchant_id: merchantId,
        mode,
        supplier_id: supplierId,
        preset_id: mode === "preset" ? presetId : undefined,
        raw_text: mode === "invoice" ? rawText : mode === "voice" ? voiceText : undefined,
        language,
      };
      const data = await api.extractInvoice(payload);
      onExtracted(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="sb-surface p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-[28px] font-bold text-ink leading-tight">
            Plan your next purchase
          </h2>
          <p className="text-sm text-slatebrand">
            Enter a supplier order by preset, invoice text/photo, or voice note.
          </p>
        </div>

        <div role="tablist" aria-label="Input method" className="flex flex-wrap gap-2 bg-paper p-1.5 rounded-xl border border-rule">
          {[
            { id: "preset", label: "Preset order", icon: FileText },
            { id: "invoice", label: "Invoice / OCR", icon: Camera },
            { id: "voice", label: "Voice entry", icon: Mic },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(tab.id)}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg transition ${
                  active
                    ? "bg-ink text-white shadow-sm"
                    : "text-slatebrand hover:text-ink hover:bg-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upcoming Opportunity Notice */}
      {trigger && (
        <section aria-label="Upcoming opportunity" className="sb-summary p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <CalendarClock className="w-5 h-5 text-ink shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs uppercase tracking-wider text-slatebrand font-medium">
                {trigger.festival_name} · {trigger.days_until} days away
                {trigger.recommended_safe_loan ? ` · Indicative ${formatINR(trigger.recommended_safe_loan)}` : ""}
              </p>
              <p className="text-sm font-semibold text-ink">{trigger.headline}</p>
              <p className="text-xs text-slatebrand leading-relaxed">
                {trigger.detail}{" "}
                {trigger.assessed_at && (
                  <time dateTime={trigger.assessed_at}>
                    ({new Date(trigger.assessed_at).toLocaleString("en-IN")})
                  </time>
                )}
              </p>
              {trigger.opportunity_id && (
                <div className="flex flex-wrap gap-4 pt-1 text-xs">
                  {["snooze", "dismiss"].map((action) => (
                    <button
                      key={action}
                      type="button"
                      className="underline font-medium text-ink hover:text-slatebrand"
                      onClick={async () => {
                        try {
                          await api.changeOpportunity(merchantId, trigger.opportunity_id, action);
                          setTrigger(await api.getTrigger(merchantId));
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      {action === "snooze" ? "Remind me in one hour" : "Dismiss opportunity"}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode("preset");
              setPresetId(trigger.preset_id || "ramesh_festival");
            }}
            className="sb-btn-secondary px-4 text-xs font-semibold shrink-0"
          >
            Load restock plan
          </button>
        </section>
      )}

      {/* Main Input Surface */}
      <div className="sb-surface p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex-1 max-w-lg space-y-1.5">
            <label htmlFor="supplier-select" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
              Verified supplier
            </label>
            <select
              id="supplier-select"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="sb-input w-full px-3 text-sm"
            >
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.gstin}) — {s.upi_vpa}
                </option>
              ))}
            </select>
          </div>

          {recentOrder && (
            <button
              type="button"
              className="text-xs font-semibold text-ink underline hover:text-slatebrand min-h-[44px] text-left"
              onClick={() => {
                setMode("invoice");
                setSupplierId(recentOrder.supplier_id);
                setRawText(recentOrder.items.map((i) => `${i.name} | ${i.qty} | ${i.unit_price}`).join("\n"));
              }}
            >
              Reuse items from {recentOrder.order_id}
            </button>
          )}
        </div>

        {mode === "preset" && (
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              {
                id: "ramesh_festival",
                title: "Festival Kirana Order",
                total: 35000,
                summary: "Dal & Rice (₹12,000), Sunflower Oil (₹10,000), Biscuits & Tea (₹6,000), Dry Fruits (₹7,000).",
              },
              {
                id: "kirana_weekly",
                title: "Weekly Grocery Restock",
                total: 26900,
                summary: "Atta 50kg (₹12,800), Detergents (₹6,600), Cold Drinks (₹7,500).",
              },
            ].map((p) => {
              const selected = presetId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPresetId(p.id)}
                  className={`text-left p-4 rounded-[4px] border transition ${
                    selected
                      ? "bg-mint/50 border-ink border-l-4"
                      : "bg-surface border-rule hover:border-slatebrand"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{p.title}</span>
                    <span className="text-sm font-semibold tabular-nums text-ink">{formatINR(p.total)}</span>
                  </div>
                  <p className="text-xs text-slatebrand mt-2 leading-relaxed">{p.summary}</p>
                </button>
              );
            })}
          </div>
        )}

        {mode === "invoice" && (
          <div className="space-y-4">
            <div className="p-4 border border-dashed border-slatebrand rounded-[4px] bg-paper flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slatebrand space-y-0.5">
                <p className="font-semibold text-ink">Upload invoice photo or line-item file</p>
                <p>Accepts JPEG/PNG/WEBP (max 5 MB) or .txt/.csv</p>
                {selectedFile && <p className="text-ink font-medium">Selected: {selectedFile}</p>}
              </div>
              <div className="flex flex-wrap gap-2.5">
                <label className="sb-btn-secondary px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  Scan photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e.target.files?.[0])}
                  />
                </label>
                <label className="sb-btn-secondary px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Load .txt/.csv
                  <input
                    type="file"
                    accept=".txt,.csv"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setSelectedFile(file.name);
                      file.text().then(setRawText);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="invoice-text" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
                Line items (Item | Qty | Unit Price)
              </label>
              <textarea
                id="invoice-text"
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                className="sb-input w-full p-3 text-sm tabular-nums leading-relaxed"
              />
            </div>
          </div>
        )}

        {mode === "voice" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="voice-lang" className="sr-only">
                Voice language
              </label>
              <select
                id="voice-lang"
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setVoiceText(VOICE_PRESETS[e.target.value] || VOICE_PRESETS.hi);
                }}
                className="sb-input px-3 text-sm"
              >
                <option value="hi">Hindi (हिन्दी)</option>
                <option value="mr">Marathi (मराठी)</option>
                <option value="ta">Tamil / English</option>
              </select>
              <button
                type="button"
                onClick={handleVoiceRecord}
                className={`${listening ? "sb-btn-primary" : "sb-btn-secondary"} px-4 text-xs font-semibold inline-flex items-center gap-2`}
              >
                {listening ? <Square className="w-3.5 h-3.5" aria-hidden="true" /> : <Mic className="w-3.5 h-3.5" aria-hidden="true" />}
                {listening ? "Stop recording" : "Speak order"}
              </button>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="voice-transcript" className="block text-xs uppercase tracking-wider text-slatebrand font-medium">
                Order transcript
              </label>
              <textarea
                id="voice-transcript"
                rows={3}
                value={voiceText}
                onChange={(e) => setVoiceText(e.target.value)}
                className="sb-input w-full p-3 text-sm leading-relaxed"
              />
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="sb-alert p-3 text-xs font-medium">
            {error}
          </p>
        )}

        <div className="flex justify-end pt-2 border-t border-rule">
          <button
            type="submit"
            disabled={loading}
            className="sb-btn-primary px-6 text-sm font-semibold inline-flex items-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {loading ? "Extracting items..." : "Review order items"}
          </button>
        </div>
      </div>
    </form>
  );
}
