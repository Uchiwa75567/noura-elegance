import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { blankSettings, useShopSettings, type ShopSettings } from "@/hooks/use-shop-settings";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";

const labels: Record<keyof ShopSettings,string> = { email:"E-mail", phone:"Téléphone", address:"Adresse", hours:"Horaires", instagram:"Instagram", tiktok:"TikTok", facebook:"Facebook", pinterest:"Pinterest" };
export default function LocalShopSettings({ code }: { code: string }) {
  const current = useShopSettings();
  const [draft, setDraft] = useState<ShopSettings | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const values = draft ?? current ?? blankSettings;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!localCheckoutApi || !code || busy) return;
    setBusy(true); setStatus("");
    try {
      const response = await fetch(localCheckoutApi + "/api/v1/admin/settings", {
        method:"PUT", headers: { Authorization: "Bearer " + code, "Content-Type":"application/json" }, body:JSON.stringify(values),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) { setStatus(response.status === 400 ? "Vérifiez les coordonnées et les URL HTTPS officielles des réseaux." : "Enregistrement refusé."); return; }
      await client.invalidateQueries({ queryKey:["shop-settings"] });
      setDraft(null); setStatus("Réglages enregistrés en local.");
    } catch { setStatus("Enregistrement non confirmé."); }
    finally { setBusy(false); }
  }
  return <form className="grid gap-3 rounded border p-4 sm:grid-cols-2" onSubmit={save}>
    <h3 className="font-serif text-xl sm:col-span-2">Coordonnées et réseaux</h3>
    <p className="text-sm sm:col-span-2">Données de test uniquement. Laisser vide ce qui n'est pas validé.</p>
    {(Object.keys(labels) as (keyof ShopSettings)[]).map(key => <label key={key} className="flex flex-col gap-1">{labels[key]}<input className="rounded border px-3 py-2" value={values[key]} maxLength={300} onChange={e => setDraft({ ...values, [key]:e.target.value })} /></label>)}
    <button className="rounded bg-primary px-3 py-2 text-primary-foreground" disabled={busy}>Enregistrer les réglages</button>
    {status && <p role="status" className="text-sm">{status}</p>}
  </form>;
}
