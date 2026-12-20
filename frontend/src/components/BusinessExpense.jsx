import { useState } from "react";
import { api } from "../api";

export default function BusinessExpense({ merchantId, onSubmitted }) {
  const [purpose, setPurpose] = useState("repair");
  const [amount, setAmount] = useState("");
  const [evidence, setEvidence] = useState("");
  const [consent, setConsent] = useState(false);
  const [options, setOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const need = {merchant_id: merchantId, purpose, requested_paise: Math.round(Number(amount) * 100)};
  async function act(tenure) {
    setBusy(true);
    setError("");
    try {
      if (tenure) {
        onSubmitted(await api.businessApplication({...need, evidence, tenure_days: tenure}));
      } else {
        const detail = await api.getMerchantDetail(merchantId);
        const existing = detail.consents.find(c => c.scope === "PAYTM_UPI_QR_HISTORY_60D");
        if (!existing?.granted) await api.recordConsent({merchant_id:merchantId, granted:true});
        setOptions(await api.productOptions(need));
      }
    } catch(e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <details className="rounded-xl border bg-white p-5 text-sm">
    <summary className="cursor-pointer font-bold">Finance a repair, equipment or working capital</summary>
    <form className="mt-4 grid gap-3" onSubmit={e => {e.preventDefault(); act();}}>
      <label>Business purpose <select className="border rounded p-2" value={purpose} onChange={e => {setPurpose(e.target.value);setOptions([]);}}>
        <option value="repair">Repair</option><option value="equipment">Equipment</option><option value="working_capital">Working capital</option>
      </select></label>
      <label>Amount needed (₹) <input className="border rounded p-2" type="number" min="0.01" step="0.01" required value={amount}
        onChange={e => {setAmount(e.target.value);setOptions([]);}} /></label>
      <label><input type="checkbox" required checked={consent} onChange={e => {setConsent(e.target.checked);setOptions([]);}} /> Use my last 60 days of QR receipts for this assessment.</label>
      <button disabled={busy} className="justify-self-start underline">Compare repayment terms</button>
    </form>
    {options.length > 0 && <div className="mt-4 space-y-3">
      <label>Describe the expense or reference your estimate
        <textarea className="block border rounded p-2 w-full" maxLength={500} value={evidence} onChange={e=>setEvidence(e.target.value)} />
      </label>
      {options.map(o => <div className="border-t pt-2" key={o.tenure_days}>
        {o.tenure_days} days · fee ₹{o.fee} · interest ₹{o.interest} · total ₹{o.total_repayable}
        {o.affordable ? <button className="ml-3 underline" disabled={busy || evidence.trim().length < 8}
          onClick={()=>act(o.tenure_days)}>Request lender review</button> : <p>Above current capacity or below the product minimum.</p>}
      </div>)}
    </div>}
    {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
  </details>;
}

