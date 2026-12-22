import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { blankSettings, useShopSettings, days, type WeeklyHours, type ShopSettings } from "@/hooks/use-shop-settings";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";
import {adminFetch} from "@/lib/managed-admin";

const labels: Record<Exclude<keyof ShopSettings,"weeklyHours"|"hours">,string> = { email:"E-mail", phone:"Téléphone", address:"Adresse", instagram:"Instagram", tiktok:"TikTok", facebook:"Facebook", pinterest:"Pinterest" };
export default function LocalShopSettings({ code }: { code: string }) {
  const current = useShopSettings();
  const [draft, setDraft] = useState<ShopSettings | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const values = draft ?? current ?? blankSettings;
  const hours=values.weeklyHours??Array.from({length:7},()=>[]) as WeeklyHours;
  function changeDay(index:number,slots:WeeklyHours[number]){const copy=hours.map(d=>d.map(s=>({...s})));copy[index]=slots;setDraft({...values,weeklyHours:copy});}
  function changeTime(day:number,slot:number,key:"open"|"close",value:string){const slots=hours[day].map(s=>({...s}));slots[slot][key]=value;changeDay(day,slots);}
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!localCheckoutApi || !code || busy) return;
    setBusy(true); setStatus("");
    try {
      const response = await adminFetch(localCheckoutApi + "/api/v1/admin/settings", {
        method:"PUT", headers: { Authorization: "Bearer " + code, "Content-Type":"application/json" }, body:JSON.stringify(values),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) { setStatus(response.status === 400 ? "Vérifiez les coordonnées et les URL HTTPS officielles des réseaux." : "Enregistrement refusé."); return; }
      await client.invalidateQueries({ queryKey:["shop-settings"] });
      setDraft(null); setStatus("Réglages enregistrés en local.");
    } catch { setStatus("Enregistrement non confirmé."); }
    finally { setBusy(false); }
  }
  return <form className="na-settings" onSubmit={save}>
    <section className="na-panel"><p className="na-kicker">Informations publiques</p><h3>Coordonnées et réseaux</h3><p>Ces informations seront affichées dans Contact et le pied de page de la boutique. Laissez vide ce qui n’est pas validé.</p><div className="na-form-grid">{(["email","phone","address"] as const).map(key=><label key={key} className={key==="address"?"na-span":""}>{labels[key]}<input className="na-input" value={values[key]} type={key==="email"?"email":key==="phone"?"tel":"text"} maxLength={300} onChange={e=>setDraft({...values,[key]:e.target.value})}/></label>)}</div></section>
    <section className="na-panel"><p className="na-kicker">Communauté</p><h3>Réseaux sociaux</h3><p>Insérez uniquement des liens HTTPS vers les profils officiels de la boutique.</p><div className="na-form-grid">{(["instagram","tiktok","facebook","pinterest"] as const).map(key=><label key={key}>{labels[key]}<input type="url" placeholder={"https://www."+key+".com/…"} className="na-input" value={values[key]} maxLength={300} onChange={e=>setDraft({...values,[key]:e.target.value})}/></label>)}</div></section>
    <section className="na-panel"><p className="na-kicker">Planning</p><h3>Horaires d’ouverture</h3><p>Activez les jours d’ouverture et définissez jusqu’à deux plages. Les jours identiques sont regroupés sur la boutique.</p>{!values.weeklyHours&&values.hours&&<p className="na-alert mt-3">Ancien horaire : {values.hours}. Configurez la semaine pour le remplacer.</p>}<div className="na-hours">{days.map((day,index)=><div key={day} className="na-day"><div className="na-day-head"><strong>{day}</strong><label><input type="checkbox" checked={hours[index].length>0} aria-label={day+" ouvert"} onChange={e=>changeDay(index,e.target.checked?[{open:"09:00",close:"18:00"}]:[])}/>{hours[index].length?"Ouvert":"Fermé"}</label></div>{hours[index].map((slot,i)=><div key={i} className="na-slot"><label>Ouverture<input required aria-label={day+" ouverture "+(i+1)} type="time" value={slot.open} onChange={e=>changeTime(index,i,"open",e.target.value)} className="na-input"/></label><label>Fermeture<input required aria-label={day+" fermeture "+(i+1)} type="time" value={slot.close} onChange={e=>changeTime(index,i,"close",e.target.value)} className="na-input"/></label><button type="button" className="na-text-button" onClick={()=>changeDay(index,hours[index].filter((_,x)=>x!==i))}>Retirer</button></div>)}{hours[index].length===1&&<button type="button" className="na-text-button mt-2" onClick={()=>changeDay(index,[...hours[index],{open:"18:00",close:"20:00"}])}>+ Seconde plage</button>}</div>)}</div></section>
    <div className="na-form-actions"><button className="na-primary" disabled={busy}>{busy?"Enregistrement…":"Enregistrer les réglages"}</button>{status&&<p role="status">{status}</p>}</div>
  </form>;
}
