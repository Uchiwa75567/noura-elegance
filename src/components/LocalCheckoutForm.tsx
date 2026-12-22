import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import type { CartItem } from "@/context/CartContext";

const api = import.meta.env.VITE_LOCAL_CHECKOUT_URL?.trim().replace(/\/+$/, "");
export const localCheckoutEnabled = Boolean(import.meta.env.DEV && api && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api));
const preprodApi=import.meta.env.VITE_PREPRODUCTION_API_URL?.trim().replace(/\/+$/,"");
const authUrl=import.meta.env.VITE_NEON_AUTH_URL?.trim();
export const managedAdminEnabled=Boolean(!localCheckoutEnabled&&import.meta.env.VITE_PREPRODUCTION_ENABLED==="1"&&preprodApi&&/^https:\/\/[^/]+$/.test(preprodApi)&&authUrl&&/^https:\/\/[^/]+\.neon\.tech\/.+\/auth$/.test(authUrl));
export const checkoutEnabled=localCheckoutEnabled||managedAdminEnabled;
export const localCheckoutApi = localCheckoutEnabled ? api : managedAdminEnabled?preprodApi:undefined;
const schema = z.object({
  id: z.string().uuid(),
  subtotalFcfa: z.number().int().nonnegative(),
  totalFcfa: z.number().int().nonnegative().nullable(),
  status: z.literal("pending_confirmation"),
});
type Receipt = z.infer<typeof schema>;

export function LocalCheckoutForm({ items, onSuccess }: {
  items: CartItem[];
  onSuccess: (result: Receipt) => void;
}) {
  const [delivery, setDelivery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checkoutEnabled || lock.current) return;
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? "").trim(),
      phone: String(form.get("phone") ?? "").trim(),
      fulfillment: delivery ? "delivery" : "pickup",
      address: delivery ? String(form.get("address") ?? "").trim() : null,
      payment: form.get("payment"),
      items: items.map(({ product, quantity }) => ({ id: product.id, quantity })),
    };
    const key = JSON.stringify(body);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      const response = await fetch(localCheckoutApi + "/api/v1/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, requestId: attempt.current.id }),
        signal: AbortSignal.timeout(12000),
      });
      if (response.status === 409) {
        setError("Article indisponible ou demande déjà reçue. Vérifie avant de recommencer.");
        return;
      }
      if (response.status === 400) {
        setError("Vérifie les coordonnées et les quantités.");
        return;
      }
      if (response.status !== 201) throw new Error("Order endpoint unavailable");
      onSuccess(schema.parse(await response.json()));
    } catch {
      setError("Aucune confirmation du serveur. Réessaie avec les mêmes informations pour éviter un doublon.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 font-sans text-sm">
      <p className="text-xs text-muted-foreground">Essai local • aucun paiement</p>
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">Nom<input name="name" autoComplete="name" required minLength={2} maxLength={120} className="mt-1 w-full border p-2" /></label>
        <label className="block">Téléphone<input name="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={25} className="mt-1 w-full border p-2" /></label>
        <label className="block">Mode de réception
          <select name="fulfillment" value={delivery ? "delivery" : "pickup"} onChange={({target}) => setDelivery(target.value === "delivery")} className="mt-1 w-full border p-2">
            <option value="pickup">Retrait</option><option value="delivery">Livraison</option>
          </select>
        </label>
        {delivery && <label className="block">Adresse de livraison<textarea name="address" required minLength={5} maxLength={300} className="mt-1 w-full border p-2" /></label>}
        <label className="block">Mode de paiement
          <select name="payment" required defaultValue="" className="mt-1 w-full border p-2">
            <option value="" disabled>Choisir</option><option value="cash">Espèces</option><option value="mobile_money">Mobile Money</option>
          </select>
        </label>
        {delivery && <p className="text-xs text-muted-foreground">Frais de livraison à confirmer.</p>}
        <button type="submit" className="w-full rounded-sm bg-primary px-4 py-3 text-primary-foreground">
          {busy ? "Enregistrement…" : "Envoyer la demande de commande"}
        </button>
      </fieldset>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </form>
  );
}

export function OrderReceipt({ result }: { result: Receipt }) {
  return (
    <section role="status" className="rounded-sm border p-6 font-sans">
      <h2 className="mb-2 font-serif text-xl">Demande enregistrée</h2>
      <p>Référence : {result.id}</p>
      <p>Articles : {result.subtotalFcfa.toLocaleString("fr-FR")} FCFA.</p>
      {result.totalFcfa === null ? <p>Frais de livraison à confirmer.</p> : <p>Total : {result.totalFcfa.toLocaleString("fr-FR")} FCFA.</p>}
      <p>Aucun paiement effectué. Commande en attente de confirmation.</p>
    </section>
  );
}
