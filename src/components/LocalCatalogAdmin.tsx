import { useEffect, useState, type FormEvent } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";

type Category = { id: string; name: string; position: number };
type Collection = Category & { description: string };
type Product = Category & {
  description: string; categoryId: string; collectionId: string;
  priceFcfa: number | null; sizes: string[]; colors: string[]; isNew: boolean;
  published: boolean; imageUrl: string | null;
};
type Catalog = { categories: Category[]; collections: Collection[]; products: Product[] };
const empty: Catalog = { categories: [], collections: [], products: [] };
const field = "min-w-0 rounded border bg-background px-3 py-2";
const button = "rounded bg-primary px-3 py-2 text-primary-foreground disabled:opacity-50";
const trim = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const words = (data: FormData, key: string) => trim(data, key).split(",").map((x) => x.trim()).filter(Boolean);

export default function LocalCatalogAdmin({ accessCode, initialKind }: { accessCode: string; initialKind: "categories" | "collections" | "products" }) {
  const queryClient = useQueryClient();
  const [catalog, setCatalog] = useState<Catalog>(empty);
  const [loaded, setLoaded] = useState(false);
  const code = accessCode;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<"categories" | "collections" | "products">(initialKind);
  const [selected, setSelected] = useState("");
  const entry = catalog[kind].find((x) => x.id === selected);
  const product = kind === "products" ? entry as Product | undefined : undefined;
  const collection = kind === "collections" ? entry as Collection | undefined : undefined;

  function close() {
    setCatalog(empty); setLoaded(false); setSelected(""); setMessage("");
  }

  async function transact(action?: { path: string; method: "PUT" | "DELETE"; body?: object }) {
    if (!localCheckoutApi || busy || !code) return;
    setBusy(true); setMessage("");
    const base = localCheckoutApi + "/api/v1/admin/catalog";
    const headers = { Authorization: "Bearer " + code, "Content-Type": "application/json" };
    try {
      if (action) {
        const reply = await fetch(base + action.path, { method: action.method, headers, body: action.body ? JSON.stringify(action.body) : undefined, signal: AbortSignal.timeout(10000) });
        if (reply.status === 401) { close(); setMessage("Code de test incorrect."); return; }
        if (reply.status === 409) { setMessage("Conflit : nom déjà utilisé ou catégorie/collection encore liée à un produit."); return; }
        if (reply.status === 400) { setMessage("Vérifie les champs, le prix et la référence de photo Cloudinary."); return; }
        if (!reply.ok) throw new Error("Request failed");
      }
      const reply = await fetch(base, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (reply.status === 401) { close(); setMessage("Code de test incorrect."); return; }
      if (!reply.ok) throw new Error("Reload failed");
      const result = await reply.json() as Catalog;
      if (!Array.isArray(result.categories) || !Array.isArray(result.collections) || !Array.isArray(result.products)) throw new Error("Invalid catalog");
      setCatalog(result); setLoaded(true);
      if (action) await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      setMessage(action ? "Modification enregistrée dans la base locale." : "Catalogue local chargé.");
    } catch {
      setMessage("Impossible de confirmer la modification. Recharge le catalogue avant de réessayer.");
    } finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const key = trim(data, "id");
    const common = { name: trim(data, "name"), position: Number(trim(data, "position")) };
    const values = kind === "categories" ? common : kind === "collections" ? { ...common, description: trim(data, "description") } : {
      ...common, description: trim(data, "description"), categoryId: trim(data, "categoryId"), collectionId: trim(data, "collectionId"),
      priceFcfa: trim(data, "priceFcfa") ? Number(trim(data, "priceFcfa")) : null,
      sizes: words(data, "sizes"), colors: words(data, "colors"), imageUrl: trim(data, "imageUrl"),
      isNew: data.has("isNew"), published: data.has("published"),
    };
    await transact({ path: "/" + kind + "/" + encodeURIComponent(key), method: "PUT", body: values });
  }

  useEffect(() => { void transact(); }, [accessCode]);
  return <section className="space-y-4 rounded-xl border bg-white p-5">
    <h2 className="font-serif text-2xl">Catalogue · gestion locale</h2>
    <p className="text-sm text-muted-foreground">Catégories, collections et produits de test. Aucun accès en production.</p>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={busy} onClick={()=>void transact()}>Actualiser le catalogue</button>
    {message && <p role="status" className="text-sm">{message}</p>}
    {loaded && <div className="space-y-4">

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-6">
        <div className="space-y-3"><div className="flex items-center justify-between gap-2"><div><h3 className="font-sans font-semibold text-base">{({categories:"Catégories",collections:"Collections",products:"Produits"})[kind]}</h3><p className="text-xs text-muted-foreground">{catalog[kind].length} entrée(s) dans le catalogue local</p></div><button type="button" className="rounded-lg bg-[#895943] text-white px-3 py-2 text-sm" onClick={()=>setSelected("")}>+ Ajouter</button></div>
        {!catalog[kind].length&&<p className="p-5 text-sm text-muted-foreground rounded-lg border border-dashed">Aucune entrée pour le moment.</p>}
        {catalog[kind].map(item=><button key={item.id} type="button" onClick={()=>setSelected(item.id)} className={"w-full flex items-center gap-3 p-3 rounded-lg border text-left "+(selected===item.id?"border-[#b8876f] bg-[#faf4ee]":"bg-white hover:bg-[#faf8f5]")}>
          {kind==="products"&&(item as Product).imageUrl&&<img src={(item as Product).imageUrl!} alt="" className="rounded-md w-12 h-16 object-cover shrink-0"/>}
          <span className="flex-1 min-w-0"><span className="block text-sm font-medium break-words">{item.name}</span><span className="block text-xs text-muted-foreground mt-1">{kind==="products"?((item as Product).priceFcfa?.toLocaleString("fr-FR")??"Prix à définir")+" FCFA":kind==="collections"?"Collection":"Catégorie"}</span></span>
          {kind==="products"&&<span className="text-xs rounded-full px-2 py-1 bg-[#f1e4da] text-[#754a36] shrink-0">{(item as Product).published?"Publié":"Brouillon"}</span>}
        </button>)}
        </div><div className="space-y-3">
      <label className="flex flex-col gap-1">Sélection
        <select aria-label="Sélection" className={field} value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Créer une nouvelle entrée</option>{catalog[kind].map((item) => <option key={item.id} value={item.id}>{item.name} ({item.id})</option>)}</select>
      </label>
      <form key={kind + ":" + selected} className="grid gap-3 rounded border p-4 sm:grid-cols-2" onSubmit={save}>
        <label className="flex flex-col gap-1">Identifiant<input name="id" className={field} maxLength={64} pattern="[a-z0-9]+(-[a-z0-9]+)*" required defaultValue={entry?.id} readOnly={!!entry} /></label>
        <label className="flex flex-col gap-1">Nom<input name="name" className={field} required maxLength={120} defaultValue={entry?.name} /></label>
        <label className="flex flex-col gap-1">Position<input name="position" type="number" className={field} min={0} max={100000} required defaultValue={entry?.position ?? 0} /></label>
        {kind !== "categories" && <label className="flex flex-col gap-1 sm:col-span-2">Description<textarea name="description" className={field} required maxLength={kind === "products" ? 2000 : 1000} defaultValue={product?.description ?? collection?.description} /></label>}
        {kind === "products" && <>
          <label className="flex flex-col gap-1">Catégorie<select name="categoryId" className={field} required defaultValue={product?.categoryId ?? ""}><option value="">Choisir</option>{catalog.categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="flex flex-col gap-1">Collection<select name="collectionId" className={field} required defaultValue={product?.collectionId ?? ""}><option value="">Choisir</option>{catalog.collections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="flex flex-col gap-1">Prix en FCFA (vide = brouillon)<input name="priceFcfa" type="number" className={field} min={1} max={100000000} defaultValue={product?.priceFcfa ?? ""} /></label>
          <label className="flex flex-col gap-1">Tailles (séparées par virgules)<input name="sizes" className={field} required defaultValue={product?.sizes.join(", ")} /></label>
          <label className="flex flex-col gap-1">Couleurs (séparées par virgules)<input name="colors" className={field} required defaultValue={product?.colors.join(", ")} /></label>
          <label className="flex flex-col gap-1 sm:col-span-2">URL de photo Cloudinary<input name="imageUrl" type="url" className={field} required maxLength={512} defaultValue={product?.imageUrl ?? ""} /></label>
          <label className="flex items-center gap-2"><input name="isNew" type="checkbox" defaultChecked={product?.isNew} />Nouveauté</label>
          <label className="flex items-center gap-2"><input name="published" type="checkbox" defaultChecked={product?.published} />Publier dans le catalogue de test</label>
        </>}
        <div className="flex flex-wrap gap-3 sm:col-span-2"><button className={button} disabled={busy}>Enregistrer</button>
          {entry && <button type="button" disabled={busy} className="rounded border px-3 py-2" onClick={() => { if (window.confirm(kind === "products" ? "Retirer ce produit du catalogue local ?" : "Supprimer cette entrée locale si elle est inutilisée ?")) void transact({ path: "/" + kind + "/" + encodeURIComponent(entry.id), method: "DELETE" }); }}>{kind === "products" ? "Retirer" : "Supprimer si inutilisée"}</button>}
        </div>
      </form>
      </div></div>
    </div>}
  </section>;
}
