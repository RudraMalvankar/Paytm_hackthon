import { useEffect, useRef, useState } from "react";
import { CalendarClock, Camera, FileText, Mic, Sparkles, Square, Upload, Loader2 } from "lucide-react";
import { api } from "../api";

const VOICE_PRESETS = {
  hi: "10 bori chawal 1200 rupaye, 5 tin tel 2000 rupaye, 12 pack namkeen biscuit 500 rupaye aur 7 pack festival dry fruit 1000 rupaye chahiye",
  mr: "10 bori tandul 1200 rupaye, 5 dabbe tel 2000 rupaye, 12 pack chaha biscuit 500 rupaye ani 7 festival dry fruit 1000 rupaye",
  ta: "10 bag rice 1200, 5 tin oil 2000, 12 biscuit packs 500, 7 festival dry fruit 1000",
};

export default function MerchantInputStep({ merchantId = "M-RAMESH-001", suppliers, onExtracted }) {
  const [mode, setMode] = useState("preset"); // preset | invoice | voice
  const [supplierId, setSupplierId] = useState("SUP-001");
  const [presetId, setPresetId] = useState("ramesh_festival");
  const [recentOrder,setRecentOrder] = useState(null);
  const [trigger, setTrigger] = useState(null);
  const [rawText, setRawText] = useState(
    "Toor Dal & Basmati Rice | 10 | 1200\nFortune Sunflower Oil 15L | 5 | 2000\nBiscuits & Namkeen | 12 | 500\nFestival Dry Fruit Hampers | 7 | 1000"
  );
  const [language, setLanguage] = useState("hi");
  const [voiceText, setVoiceText] = useState(VOICE_PRESETS.hi);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api.recentOrder(merchantId).then(order => { if (!cancelled) setRecentOrder(order); }).catch(() => {});
    api
      .getTrigger(merchantId)
      .then((data) => {
        if (!cancelled) setTrigger(data);
      })
      .catch(() => {
        if (!cancelled) setTrigger(null);
      });
    return () => {
      cancelled = true;
    };
  }, [merchantId]);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const handleImageUpload = async (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5 MB.");
      return;
    }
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
        // Fallback to Web Speech API or preset below
      }
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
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
    <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Step 1 & 2: Supplier Order Input & AI Extraction</h2>
          <p className="text-sm text-slate-500">
            Upload a supplier invoice or speak in your regional language. AI extracts items, quantities, and prices.
          </p>
        </div>
        <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
          {[
            { id: "preset", label: "Demo Preset", icon: Sparkles },
            { id: "invoice", label: "Invoice OCR", icon: FileText },
            { id: "voice", label: "Regional Voice", icon: Mic },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  mode === tab.id ? "bg-[#002970] text-white shadow" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Right-Moment Seasonal / Festival Restock Trigger */}
      {trigger && (
        <div className="rounded-xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">{trigger.festival_name}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200/80 text-amber-900">
                  {trigger.days_until} days away
                </span>
                {trigger.recommended_safe_loan && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    ₹{trigger.recommended_safe_loan.toLocaleString()} indicative
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-slate-900 mt-0.5">{trigger.headline}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                {trigger.detail}{" "}{trigger.assessed_at && <time>{new Date(trigger.assessed_at).toLocaleString()}</time>}
                {trigger.recommended_safe_loan && (
                  <>Indicative limit: <strong>₹{trigger.recommended_safe_loan.toLocaleString()}</strong> ({trigger.recommended_tenure_days}d).</>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMode("preset");
              setPresetId(trigger.preset_id || "ramesh_festival");
            }}
            className="px-3.5 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition shrink-0"
          >
            Load Safe Restock Plan
          </button>
        </div>
      )}

      {recentOrder && <button type="button" className="text-sm underline" onClick={() => {
        setMode("invoice"); setSupplierId(recentOrder.supplier_id);
        setRawText(recentOrder.items.map(i => `${i.name} | ${i.qty} | ${i.unit_price}`).join("\n"));
      }}>Review items from {recentOrder.order_id}</button>}
      {trigger?.opportunity_id && <div className="flex gap-3">
        {["dismiss","snooze"].map(action => <button key={action} type="button" className="text-sm underline" onClick={async () => {
          try { await api.changeOpportunity(merchantId,trigger.opportunity_id,action); setTrigger(await api.getTrigger(merchantId)); }
          catch (e) { setError(e.message); }
        }}>{action === "snooze" ? "Remind me in one hour" : "Dismiss opportunity"}</button>)}
      </div>}
      {/* Verified Supplier */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
          Verified Supplier (Paytm Registry)
        </label>
        <select
          value={supplierId}
          onChange={(e) => setSupplierId(e.target.value)}
          className="w-full sm:w-96 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-[#00BAF2] focus:outline-none"
        >
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.gstin}) — {s.upi_vpa}
            </option>
          ))}
        </select>
      </div>

      {mode === "preset" && (
        <div className="grid sm:grid-cols-2 gap-4">
          <div
            onClick={() => setPresetId("ramesh_festival")}
            className={`p-4 rounded-xl border-2 cursor-pointer transition ${
              presetId === "ramesh_festival" ? "border-[#00BAF2] bg-sky-50/50" : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Ramesh Festival Kirana Order</span>
              <span className="text-xs font-bold bg-[#002970] text-white px-2 py-0.5 rounded-full">₹35,000</span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              4 SKU groups: Dal & Rice (₹12k), Sunflower Oil (₹10k), Biscuits/Tea (₹6k), Festival Dry Fruits (₹7k).
            </p>
          </div>

          <div
            onClick={() => setPresetId("kirana_weekly")}
            className={`p-4 rounded-xl border-2 cursor-pointer transition ${
              presetId === "kirana_weekly" ? "border-[#00BAF2] bg-sky-50/50" : "border-slate-200 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Weekly Grocery Restock</span>
              <span className="text-xs font-bold bg-[#002970] text-white px-2 py-0.5 rounded-full">₹26,900</span>
            </div>
            <p className="text-xs text-slate-600 mt-1.5">
              3 SKU groups: Atta 50kg (₹12.8k), Detergents (₹6.6k), Cold Drinks (₹7.5k).
            </p>
          </div>
        </div>
      )}

      {mode === "invoice" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
              Invoice Line Items (Item | Qty | Unit Price) or Bill Photo
            </label>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg cursor-pointer hover:bg-emerald-100 transition">
                <Camera className="w-3.5 h-3.5" />
                Scan Bill Photo (AI Vision)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e.target.files?.[0])}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[#002970] cursor-pointer hover:underline">
                <Upload className="w-3.5 h-3.5" />
                Upload .txt/.csv
                <input
                  type="file"
                  accept=".txt,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    file.text().then(setRawText);
                  }}
                />
              </label>
            </div>
          </div>
          <textarea
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-3 text-sm font-mono focus:ring-2 focus:ring-[#00BAF2] focus:outline-none"
          />
        </div>
      )}

      {mode === "voice" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value);
                setVoiceText(VOICE_PRESETS[e.target.value] || VOICE_PRESETS.hi);
              }}
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="mr">Marathi (मराठी)</option>
              <option value="ta">Tamil / English</option>
            </select>
            <button
              type="button"
              onClick={handleVoiceRecord}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                listening ? "bg-rose-600 text-white animate-pulse" : "bg-sky-100 text-[#002970] hover:bg-sky-200"
              }`}
            >
              <Mic className="w-4 h-4" />
              {listening ? "Listening..." : "Speak Order (or Load Preset)"}
            </button>
          </div>
          <textarea
            rows={3}
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
            className="w-full rounded-xl border border-slate-300 p-3 text-sm focus:ring-2 focus:ring-[#00BAF2] focus:outline-none"
          />
        </div>
      )}

      {error && <p className="text-sm text-rose-600 font-medium">{error}</p>}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={loading}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#002970] text-white font-semibold hover:bg-blue-900 transition disabled:opacity-60"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Extract Items & Check Anomalies →
        </button>
      </div>
    </form>
  );
}
