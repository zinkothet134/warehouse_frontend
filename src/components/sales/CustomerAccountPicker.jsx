import React, {useRef, useState} from "react";
import api from "../../libs/api";
import {useLanguage} from "../../i18n/LanguageContext";

export default function CustomerAccountPicker({onSelect, disabled}) {
  const {language} = useLanguage();
  const l = (en,my) => language === "my" ? my : en;
  const [query,setQuery] = useState("");
  const [rows,setRows] = useState([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const serial = useRef(0);
  async function search() {
    const term = query.trim();
    if (!term || disabled || busy) return;
    const id = ++serial.current;
    setBusy(true);setRows([]);setMessage("");
    try {
      const {data} = await api.get("sales/customers/", {params:{search:term}});
      if (id !== serial.current) return;
      const results = Array.isArray(data) ? data : data.results;
      if (!Array.isArray(results)) throw new Error("Invalid response");
      setRows(results.slice(0,30));
      setMessage(!results.length ? l("No matches", "မတွေ့ပါ") : (data.next || results.length > 30) ? l("More results: narrow your search.", "ရလဒ်များနေပါသည်။ ပိုတိကျစွာ ရှာပါ။") : "");
    } catch { if(id === serial.current) setMessage(l("Customer search failed", "ဖောက်သည်ရှာဖွေမှု မအောင်မြင်ပါ")); }
    finally { if(id === serial.current) setBusy(false); }
  }
  return <div style={{marginBottom:12}}>
    <div style={{display:"flex",gap:6}}>
      <input style={{flex:1,minWidth:0}} value={query} disabled={disabled || busy} onChange={e=>{setQuery(e.target.value);setRows([]);setMessage("");}} placeholder={l("Existing customer: phone / name", "ရှိပြီးသားဖောက်သည် - ဖုန်း / အမည်")} aria-label={l("Find existing customer", "ရှိပြီးသားဖောက်သည်ရှာရန်")} onKeyDown={e=>{if(e.key === "Enter"){e.preventDefault();search();}}}/>
      <button type="button" disabled={disabled || busy || !query.trim()} onClick={search}>{busy ? "…" : l("Search", "ရှာရန်")}</button>
    </div>
    {message && <small role="status">{message}</small>}
    {rows.map(c=><button key={c.id} type="button" disabled={disabled || busy} style={{display:"block",width:"100%",textAlign:"left",marginTop:4,padding:6}} onClick={()=>{onSelect(c);setRows([]);setQuery("");setMessage("");}}>{c.name} · #{c.id} · {c.phone || "—"} · {c.email && c.email.toLowerCase() !== "default@gmail.com" ? c.email : "—"}</button>)}
  </div>;
}
