import { useEffect, useState, type FormEvent } from "react";

import { ArrowLeft, Pencil, Plus, Search, SlidersHorizontal, RefreshCw, Package, ImagePlus, X, UploadCloud } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";
import {adminFetch} from "@/lib/managed-admin";

type Category = { id: string; name: string; position: number };
type Collection = Category & { description: string };
type Product = Category & {
  description: string; categoryId: string; collectionId: string;
  priceFcfa: number | null; sizes: string[]; colors: string[]; isNew: boolean;
  published: boolean; imageUrl: string | null;
};
type Catalog = { categories: Category[]; collections: Collection[]; products: Product[] };
const empty: Catalog = { categories: [], collections: [], products: [] };
const field = "na-input";
const button = "na-primary";
const trim = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
const words = (data: FormData, key: string) => trim(data, key).split(",").map((x) => x.trim()).filter(Boolean);

export default function LocalCatalogAdmin({ accessCode, initialKind }: { accessCode: string; initialKind: "categories" | "collections" | "products" }) {
  const queryClient = useQueryClient();
  const [catalog, setCatalog] = useState<Catalog>(empty);
  const [loaded, setLoaded] = useState(false);
  const code = accessCode;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const kind=initialKind; const navigate=useNavigate(); const location=useLocation();
  const basePath="/admin/"+({products:"produits",categories:"categories",collections:"collections"})[kind];
  const editing=location.pathname.startsWith(basePath+"/modifier/"); const selected=editing?decodeURIComponent(location.pathname.slice((basePath+"/modifier/").length)):""; const formPage=editing||location.pathname===basePath+"/nouveau";
  const [search,setSearch]=useState("");const [publication,setPublication]=useState("all");
  const entry = catalog[kind].find((x) => x.id === selected);
  const product = kind === "products" ? entry as Product | undefined : undefined;
  const collection = kind === "collections" ? entry as Collection | undefined : undefined;
  const [photo,setPhoto]=useState<File|null>(null),[preview,setPreview]=useState(""),[removed,setRemoved]=useState(false),[dragging,setDragging]=useState(false),[uploading,setUploading]=useState(false);
  useEffect(()=>{setPhoto(null);setRemoved(false);},[kind,selected,formPage]);
  useEffect(()=>{if(!photo){setPreview("");return;}const url=URL.createObjectURL(photo);setPreview(url);return()=>URL.revokeObjectURL(url);},[photo]);
  const photoPreview=preview||(!removed?product?.imageUrl:"");
  function pick(file?:File){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){setMessage("Choisissez une image JPG, PNG ou WebP de 5 Mo maximum.");return;}setMessage("");setPhoto(file);setRemoved(false);}

  function close() {
    setCatalog(empty); setLoaded(false); navigate(basePath); setMessage("");
  }

  async function transact(action?: { path: string; method: "PUT" | "DELETE"; body?: object }) {
    if (!localCheckoutApi || busy || !code) return false;
    setBusy(true); setMessage("");
    const base = localCheckoutApi + "/api/v1/admin/catalog";
    const headers = { Authorization: "Bearer " + code, "Content-Type": "application/json" };
    try {
      if (action) {
        const reply = await adminFetch(base + action.path, { method: action.method, headers, body: action.body ? JSON.stringify(action.body) : undefined, signal: AbortSignal.timeout(10000) });
        if (reply.status === 401) { close(); setMessage("Code de test incorrect."); return; }
        if (reply.status === 409) { setMessage("Conflit : nom déjà utilisé ou catégorie/collection encore liée à un produit."); return; }
        if (reply.status === 400) { setMessage("Vérifie les champs, le prix et la référence de photo Cloudinary."); return; }
        if (!reply.ok) throw new Error("Request failed");
      }
      const reply = await adminFetch(base, { headers, cache: "no-store", signal: AbortSignal.timeout(10000) });
      if (reply.status === 401) { close(); setMessage("Code de test incorrect."); return; }
      if (!reply.ok) throw new Error("Reload failed");
      const result = await reply.json() as Catalog;
      if (!Array.isArray(result.categories) || !Array.isArray(result.collections) || !Array.isArray(result.products)) throw new Error("Invalid catalog");
      setCatalog(result); setLoaded(true);
      if (action) await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      setMessage(action ? "Modification enregistrée dans la base locale." : "");
      return true;
    } catch {
      setMessage("Impossible de confirmer la modification. Recharge le catalogue avant de réessayer.");return false;
    } finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(busy||uploading||!localCheckoutApi||!code)return;
    const data = new FormData(event.currentTarget);
    const key = trim(data, "id");
    let imageUrl=removed?null:product?.imageUrl??null; let simulated=false;
    if(kind==="products"&&photo){setUploading(true);try{const response=await adminFetch(localCheckoutApi+"/api/v1/admin/catalog/photos",{method:"POST",headers:{Authorization:"Bearer "+code,"Content-Type":photo.type},body:photo,signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error();const result=await response.json();imageUrl=result.url;simulated=result.simulated===true;}catch{setMessage("Téléversement refusé ou indisponible. Vérifiez la configuration Cloudinary et le fichier.");return;}finally{setUploading(false);}}
    if(kind==="products"&&data.has("published")&&!imageUrl){setMessage("Ajoutez une photo avant de publier le produit.");return;}
    const common = { name: trim(data, "name"), position: Number(trim(data, "position")) };
    const values = kind === "categories" ? common : kind === "collections" ? { ...common, description: trim(data, "description") } : {
      ...common, description: trim(data, "description"), categoryId: trim(data, "categoryId"), collectionId: trim(data, "collectionId"),
      priceFcfa: trim(data, "priceFcfa") ? Number(trim(data, "priceFcfa")) : null,
      sizes: words(data, "sizes"), colors: words(data, "colors"), imageUrl,
      isNew: data.has("isNew"), published: data.has("published"),
    };
    const saved=await transact({ path: "/" + kind + "/" + encodeURIComponent(key), method: "PUT", body: values });
    if(saved){setPhoto(null);setRemoved(false);navigate(basePath);}
    if(saved&&simulated)setMessage("Téléversement simulé en démo : illustration de test, pas de fichier envoyé sur Cloudinary.");
  }

  useEffect(() => { void transact(); }, [accessCode]);
  const names={products:"Produits",categories:"Catégories",collections:"Collections"};
  const singular={products:"produit",categories:"catégorie",collections:"collection"};
  const rows=catalog[kind].filter(item=>item.name.toLowerCase().includes(search.toLowerCase())||item.id.toLowerCase().includes(search.toLowerCase())).filter(item=>kind!=="products"||publication==="all"||((item as Product).published===(publication==="published")));
  const add=()=>{setMessage("");navigate(basePath+"/nouveau")};
  const edit=(id:string)=>{setMessage("");navigate(basePath+"/modifier/"+encodeURIComponent(id))};
  if(!loaded)return <section className="na-panel na-empty">{message?<><h3>Impossible de charger le catalogue</h3><p role="status">{message}</p><button className="na-secondary" onClick={()=>void transact()}>Réessayer</button></>:<p role="status">Chargement du catalogue…</p>}</section>;
  if(editing&&!entry)return <section className="na-panel na-empty"><h3>Élément introuvable</h3><button className="na-secondary" onClick={()=>navigate(basePath)}>Retour à la liste</button></section>;
  return <section className={formPage?"na-form-page":"na-panel na-catalog-list"}>
    {!formPage?<><div className="na-panel-heading"><div><p className="na-kicker">Catalogue</p><h2>{names[kind]}</h2><p>{catalog[kind].length} entrée(s) · Gestion de la boutique locale</p></div><button className="na-primary" type="button" onClick={add}><Plus size={16}/> Ajouter</button></div>
    {message&&<div className="mx-5 mb-4 na-form-note" role="status">{message}</div>}
    <div className="na-toolbar"><label className="na-search"><Search size={16}/><input aria-label="Rechercher dans le catalogue" placeholder={"Rechercher "+singular[kind]} value={search} onChange={e=>setSearch(e.target.value)}/></label>{kind==="products"&&<label className="na-filter"><SlidersHorizontal size={15}/><select value={publication} onChange={e=>setPublication(e.target.value)} aria-label="Filtrer la publication"><option value="all">Tous les statuts</option><option value="published">Publiés</option><option value="draft">Brouillons</option></select></label>}<button className="na-secondary" disabled={busy} onClick={()=>void transact()}><RefreshCw size={15}/> Actualiser</button></div>
    {!rows.length?<div className="na-empty"><Package size={32}/><h3>{search||publication!=="all"?"Aucun résultat":"Aucun élément enregistré"}</h3><p>{search||publication!=="all"?"Modifiez les filtres de votre recherche.":"Ajoutez un premier élément pour organiser votre boutique."}</p><button className="na-text-button" type="button" onClick={add}>Ajouter {singular[kind]}</button></div>:<div className="na-table-scroll na-catalog-table"><table className="na-table"><thead><tr><th>{names[kind]}</th>{kind==="products"?<><th>Catégorie</th><th>Prix</th><th>Statut</th></>:<><th>Position</th><th>Produits associés</th></>}<th>Actions</th></tr></thead><tbody>{rows.map(item=><tr key={item.id}><td><span className="na-catalog-name">{kind==="products"&&((item as Product).imageUrl?<img src={(item as Product).imageUrl!} alt=""/>:<span className="na-photo-placeholder"><ImagePlus size={20}/></span>)}<span><strong>{item.name}</strong><small>{item.id}</small></span></span></td>{kind==="products"?<><td>{catalog.categories.find(c=>c.id===(item as Product).categoryId)?.name??"—"}</td><td><strong>{(item as Product).priceFcfa===null?"À définir":(item as Product).priceFcfa!.toLocaleString("fr-FR")+" FCFA"}</strong></td><td><span className={"na-pill "+((item as Product).published?"na-status-confirmed":"")}><i/>{(item as Product).published?"Publié":"Brouillon"}</span></td></>:<><td>{item.position}</td><td>{catalog.products.filter(p=>(kind==="categories"?p.categoryId:p.collectionId)===item.id).length}</td></>}<td><button type="button" className="na-detail-button" aria-label={"Modifier "+item.name} onClick={()=>edit(item.id)}><Pencil size={14}/> Modifier</button></td></tr>)}</tbody></table></div>}</>:<>
    <button type="button" className="na-text-button" onClick={()=>navigate(basePath)}><ArrowLeft size={16}/> Retour à la liste</button>
    <div className="na-panel na-form"><div className="mb-5"><p className="na-kicker">{editing?"Modification":"Création"}</p><h2 className="text-2xl">{editing?"Modifier : "+entry?.name:"Ajouter "+(kind==="products"?"un ":"une ")+singular[kind]}</h2><p className="text-sm text-[#756e68] mt-1">{editing?"Mettez à jour les informations avant d’enregistrer.":"Renseignez les informations pour créer un nouvel élément."}</p></div>
    {message&&<div className="na-form-note mb-4" role="status">{message}</div>}
<form key={kind + ":" + selected} className="na-form-grid" onSubmit={save}>
        <label className="flex flex-col gap-1">Identifiant<input name="id" className={field} maxLength={64} pattern="[a-z0-9]+(-[a-z0-9]+)*" required defaultValue={entry?.id} readOnly={!!entry} /></label>
        <label className="flex flex-col gap-1">Nom<input name="name" className={field} required maxLength={120} defaultValue={entry?.name} /></label>
        <label className="flex flex-col gap-1">Position<input name="position" type="number" className={field} min={0} max={100000} required defaultValue={entry?.position ?? 0} /></label>
        {kind !== "categories" && <label className="flex flex-col gap-1 na-span">Description<textarea name="description" className={field} required maxLength={kind === "products" ? 2000 : 1000} defaultValue={product?.description ?? collection?.description} /></label>}
        {kind === "products" && <>
          <label className="flex flex-col gap-1">Catégorie<select name="categoryId" className={field} required defaultValue={product?.categoryId ?? ""}><option value="">Choisir</option>{catalog.categories.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="flex flex-col gap-1">Collection<select name="collectionId" className={field} required defaultValue={product?.collectionId ?? ""}><option value="">Choisir</option>{catalog.collections.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="flex flex-col gap-1">Prix en FCFA (vide = brouillon)<input name="priceFcfa" type="number" className={field} min={1} max={100000000} defaultValue={product?.priceFcfa ?? ""} /></label>
          <label className="flex flex-col gap-1">Tailles (séparées par virgules)<input name="sizes" className={field} required defaultValue={product?.sizes.join(", ")} /></label>
          <label className="flex flex-col gap-1">Couleurs (séparées par virgules)<input name="colors" className={field} required defaultValue={product?.colors.join(", ")} /></label>
          <section className="na-span space-y-2"><p className="font-medium text-sm">Photo du produit</p><label onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);pick(e.dataTransfer.files[0])}} className={"na-photo-drop "+(dragging?"bg-[#f1e4da]":"")}>{photoPreview?<img src={photoPreview} alt="Aperçu photo du produit" className="max-h-40 max-w-full rounded object-contain"/>:<ImagePlus size={30} className="text-[#895943]"/>}<span className="mt-2 text-sm font-medium text-[#754a36]">{photoPreview?"Remplacer la photo":"Glissez une photo ici ou choisissez un fichier"}</span><span className="text-xs text-muted-foreground">JPG, PNG ou WebP · 5 Mo maximum</span><input type="file" aria-label="Choisir une photo" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy||uploading} onChange={e=>pick(e.target.files?.[0])}/></label>{photoPreview&&<button type="button" className="text-xs inline-flex items-center gap-1 text-[#895943]" onClick={()=>{setPhoto(null);setRemoved(true);}}><X size={14}/> Retirer la photo</button>}{photo&&<p className="text-xs text-muted-foreground flex items-center gap-2"><UploadCloud size={15}/>{photo.name} · sera envoyée à l’enregistrement</p>}</section>
          <label className="na-check"><input name="isNew" type="checkbox" defaultChecked={product?.isNew} />Nouveauté</label>
          <label className="na-check"><input name="published" type="checkbox" defaultChecked={product?.published} />Publier dans le catalogue de test</label>
        </>}
        <div className="na-form-actions na-span"><button className={button} disabled={busy||uploading}>{uploading?"Téléversement…":"Enregistrer"}</button><button type="button" className="na-secondary" onClick={()=>navigate(basePath)} disabled={busy||uploading}>Annuler</button>
          {entry && <button type="button" disabled={busy} className="na-secondary na-danger" onClick={() => { if (window.confirm(kind === "products" ? "Retirer ce produit du catalogue local ?" : "Supprimer cette entrée locale si elle est inutilisée ?")) void transact({ path: "/" + kind + "/" + encodeURIComponent(entry.id), method: "DELETE" }).then(ok=>{if(ok)navigate(basePath)}); }}>{kind === "products" ? "Retirer" : "Supprimer si inutilisée"}</button>}
        </div>
      </form>
    </div></>}
  </section>;
}
