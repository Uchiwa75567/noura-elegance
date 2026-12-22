import { useState, type FormEvent } from "react";
import { z } from "zod";
import LocalCatalogAdmin from "@/components/LocalCatalogAdmin";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";

const orders = z.object({ orders: z.array(z.object({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
  customerName: z.string(),
  phone: z.string(),
  fulfillment: z.enum(["pickup", "delivery"]),
  deliveryAddress: z.string().nullable(),
  paymentMethod: z.enum(["cash", "mobile_money"]),
  paymentStatus: z.enum(["pending", "paid", "failed"]),
  orderStatus: z.enum(["pending_confirmation", "confirmed", "cancelled", "fulfilled"]),
  subtotalFcfa: z.number().int(),
  totalFcfa: z.number().int().nullable(),
  items: z.array(z.object({ id: z.string(), name: z.string(), unitPriceFcfa: z.number().int(), quantity: z.number().int() })),
})) });

const fcfa = (n: number) => n.toLocaleString("fr-FR") + " FCFA";
const orderLabels = { pending_confirmation: "À confirmer", confirmed: "Confirmée", cancelled: "Annulée", fulfilled: "Traitée" };
const paymentLabels = { pending: "En attente", paid: "Confirmé", failed: "Échec" };

export default function LocalOrdersPage() {
  const [list, setList] = useState<z.infer<typeof orders>["orders"] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function openOrders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!localCheckoutApi || busy) return;
    const form = event.currentTarget;
    const secret = String(new FormData(form).get("token") ?? "").trim();
    form.reset();
    setError("");
    setList(null);
    setBusy(true);
    try {
      const reply = await fetch(localCheckoutApi + "/api/v1/admin/orders", {
        headers: { Authorization: "Bearer " + secret },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (reply.status === 401) {
        setError("Code de test incorrect.");
        return;
      }
      if (!reply.ok) throw new Error("Read failed");
      setList(orders.parse(await reply.json()).orders);
    } catch {
      setError("Impossible de charger les commandes locales.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="container mx-auto max-w-4xl space-y-5 px-4 py-10">
      <header><p className="text-sm text-muted-foreground">Administration • essai local</p><h1 className="font-serif text-3xl">Commandes</h1></header>
      <form onSubmit={openOrders} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 font-sans text-sm">Code de test
          <input name="token" type="password" autoComplete="off" required className="rounded border px-3 py-2" />
        </label>
        <button type="submit" disabled={busy} className="rounded bg-primary px-4 py-2 text-primary-foreground">{busy ? "Chargement…" : "Consulter les commandes"}</button>
        {list && <button type="button" onClick={() => { setList(null); setError(""); }} className="rounded border px-4 py-2">Fermer la liste</button>}
      </form>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {list?.length === 0 && <p>Aucune commande enregistrée.</p>}
      {list?.map((o) => (
        <article key={o.id} className="space-y-2 rounded border p-4">
          <h2 className="font-medium">{o.customerName} · {orderLabels[o.orderStatus]}</h2>
          <p className="break-words text-xs text-muted-foreground">{o.id} · {new Date(o.createdAt).toLocaleString("fr-FR")}</p>
          <p>{o.fulfillment === "pickup" ? "Retrait" : "Livraison : " + (o.deliveryAddress ?? "adresse non renseignée")} · {o.phone}</p>
          <ul className="list-disc pl-5">{o.items.map((item) => <li key={item.id}>{item.name} × {item.quantity} · {fcfa(item.unitPriceFcfa)} / unité</li>)}</ul>
          <p>{o.totalFcfa === null ? "Articles : " + fcfa(o.subtotalFcfa) + " · frais à confirmer" : "Total : " + fcfa(o.totalFcfa)}</p>
          <p>{o.paymentMethod === "cash" ? "Espèces" : "Mobile Money"} · {paymentLabels[o.paymentStatus]}</p>
        </article>
      ))}
      <LocalCatalogAdmin />
    </main>
  );
}
