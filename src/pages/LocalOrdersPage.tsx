import { useState, useEffect, type FormEvent } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { ArrowLeft, CalendarDays, Clock3, Search, SlidersHorizontal, TrendingUp, Users, Activity, ArrowRight, Eye, EyeOff, ArrowUpRight, Boxes, ChevronRight, ClipboardList, LayoutDashboard, LogOut, Package, RefreshCw, Settings, ShoppingBag, Wallet } from "lucide-react";
import "./local-admin.css";
import { z } from "zod";
import { photoUrls } from "@/data/photos";
import LocalCatalogAdmin from "@/components/LocalCatalogAdmin";
import LocalShopSettings from "@/components/LocalShopSettings";
import { localCheckoutApi, managedAdminEnabled } from "@/components/LocalCheckoutForm";
import {adminFetch, managedSession, managedSignIn,managedSignOut} from "@/lib/managed-admin";
import AdminAccountHelp from "@/components/AdminAccountHelp";

const orderShape = z.object({
  id: z.string().uuid(), createdAt: z.string().datetime(), customerName: z.string(), phone: z.string(),
  fulfillment: z.enum(["pickup", "delivery"]), deliveryAddress: z.string().nullable(),
  paymentMethod: z.enum(["cash", "mobile_money"]), paymentStatus: z.enum(["pending", "paid", "failed"]),
  orderStatus: z.enum(["pending_confirmation", "confirmed", "cancelled", "fulfilled"]),
  subtotalFcfa: z.number().int(), totalFcfa: z.number().int().nullable(),
  deliveryFeeFcfa: z.number().int().nullable().optional(),
  items: z.array(z.object({ id: z.string(), name: z.string(), unitPriceFcfa: z.number().int(), quantity: z.number().int(), photo: z.string().nullable().optional() })),
});
const orders=z.object({orders:z.array(orderShape)});
const catalogShape = z.object({ products: z.array(z.object({ published:z.boolean() })), categories:z.array(z.unknown()), collections:z.array(z.unknown()) });
type Order=z.infer<typeof orders>["orders"][number];
type Catalog=z.infer<typeof catalogShape>;
const fcfa=(n:number)=>n.toLocaleString("fr-FR")+" FCFA";
const orderLabels={pending_confirmation:"À confirmer",confirmed:"Confirmée",cancelled:"Annulée",fulfilled:"Traitée"};
const paymentLabels={pending:"En attente",paid:"Confirmé",failed:"Échec"};
type Tab="overview"|"orders"|"products"|"categories"|"collections"|"settings";
const sections:{key:Tab;label:string;icon:typeof LayoutDashboard}[]=[
 {key:"overview",label:"Vue d'ensemble",icon:LayoutDashboard},{key:"orders",label:"Commandes",icon:ClipboardList},
 {key:"products",label:"Produits",icon:ShoppingBag},{key:"categories",label:"Catégories",icon:Boxes},
 {key:"collections",label:"Collections",icon:Package},{key:"settings",label:"Paramètres",icon:Settings}
];
export default function LocalOrdersPage(){
 const [code,setCode]=useState("");
 const [list,setList]=useState<Order[]|null>(null);
 const [catalog,setCatalog]=useState<Catalog|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [showPassword,setShowPassword]=useState(false);
 const [orderFilter,setOrderFilter]=useState("all"); const [period,setPeriod]=useState(7);
 const navigate=useNavigate(); const location=useLocation();
 const pathMap:Record<Tab,string>={overview:"/admin",orders:"/admin/commandes",products:"/admin/produits",categories:"/admin/categories",collections:"/admin/collections",settings:"/admin/parametres"};
 const tab:Tab=(Object.keys(pathMap) as Tab[]).find(k=>k!=="overview"&&(location.pathname===pathMap[k]||location.pathname.startsWith(pathMap[k]+"/")))??"overview";
 const detail=location.pathname.match(/^\/admin\/commandes\/([^/]+)\/?$/)?.[1]??null;
 const [selected,setSelected]=useState<Order|null>(null); const [detailStatus,setDetailStatus]=useState("loading");
 const [versionWarning,setVersionWarning]=useState(false); const [detailRevision,setDetailRevision]=useState(0);
 useEffect(()=>{if(managedAdminEnabled||!code||!localCheckoutApi)return;const abort=new AbortController();fetch(localCheckoutApi+"/health",{cache:"no-store",signal:abort.signal}).then(r=>r.ok?r.json():null).then(h=>{if(!abort.signal.aborted)setVersionWarning(h?.localDemoVersion!==2);}).catch(()=>{if(!abort.signal.aborted)setVersionWarning(true);});return()=>abort.abort();},[code]);
 useEffect(()=>{if(!code||!detail||!localCheckoutApi)return; const abort=new AbortController();setSelected(null);setDetailStatus("loading");
 adminFetch(localCheckoutApi+"/api/v1/admin/orders/"+encodeURIComponent(detail),{headers:{Authorization:"Bearer "+code},cache:"no-store",signal:abort.signal}).then(async r=>{if(r.status===404){setDetailStatus("missing");return;} if(!r.ok)throw Error();setSelected(orderShape.parse((await r.json()).order));setDetailStatus("ready");}).catch(()=>{if(!abort.signal.aborted)setDetailStatus("error");});return()=>abort.abort();},[code,detail,detailRevision]);
 const [filter,setFilter]=useState("");
 async function reload(secret:string){
   if(!localCheckoutApi||busy)return;
   setBusy(true);setError("");
   try {
     const options={headers:{Authorization:"Bearer "+secret},cache:"no-store" as const,signal:AbortSignal.timeout(10000)};
     const [a,b]=await Promise.all([adminFetch(localCheckoutApi+"/api/v1/admin/orders",options),adminFetch(localCheckoutApi+"/api/v1/admin/catalog",options)]);
     if([401,403].includes(a.status)||[401,403].includes(b.status)){setCode("");setList(null);setCatalog(null);setError(managedAdminEnabled?"Session expirée ou compte non autorisé.":"Session de démonstration invalide.");return;}
     if(!a.ok||!b.ok)throw Error("Read failed");
     setList(orders.parse(await a.json()).orders);setCatalog(catalogShape.parse(await b.json()));setCode(secret);
   }catch{setError("Impossible de charger les données locales.");}finally{setBusy(false);}
 }
 useEffect(()=>{if(managedAdminEnabled)void managedSession().then(ok=>{if(ok)void reload("managed");}).catch(()=>{});},[]);
 async function enter(event:FormEvent<HTMLFormElement>){
   event.preventDefault(); if(!localCheckoutApi||busy)return;
   const form=event.currentTarget; const data=new FormData(form);setBusy(true);setError("");
   try{
     if(managedAdminEnabled){const ok=await managedSignIn(String(data.get("email")??""),String(data.get("password")??""));form.reset();setShowPassword(false);if(!ok){setError("Adresse e-mail ou mot de passe incorrect, ou adresse non vérifiée.");return;}await reload("managed");return;}
     const response=await fetch(localCheckoutApi+"/api/v1/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:String(data.get("email")??""),password:String(data.get("password")??"")}),signal:AbortSignal.timeout(10000)});
     form.reset();setShowPassword(false);
     if(response.status===401){setError("Adresse e-mail ou mot de passe incorrect.");return;}
     if(response.status===429){setError("Trop de tentatives. Réessayez dans une minute.");return;}
     if(!response.ok){setError("Connexion indisponible. Relancez la démonstration avec le lanceur actualisé.");return;}
     const result=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).parse(await response.json());
     await reload(result.token);
   }catch{setError("Impossible de contacter le serveur de connexion.");}finally{setBusy(false);}
 }
 async function close(){if(managedAdminEnabled){setBusy(true);try{await managedSignOut();}catch{setError("Déconnexion non confirmée. Réessayez.");setBusy(false);return;}setBusy(false);}setCode("");setList(null);setCatalog(null);navigate("/admin");setError("");}
 if(!code||!list||!catalog)return <main className="min-h-screen bg-[#f7f3ed] grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
   <section className="relative hidden lg:flex overflow-hidden min-h-screen items-end text-white">
     <img src={photoUrls["col-veiled-hero.jpg"]} alt="" className="absolute inset-0 w-full h-full object-cover"/>
     <div className="absolute inset-0 bg-black/30"/>
     <div className="relative flex flex-col justify-between min-h-screen w-full p-12 xl:p-16">
       <p className="text-xs tracking-[.32em] uppercase font-medium">Noura Aïcha · Administration</p>
       <div className="max-w-lg"><p className="text-xs uppercase tracking-[.24em] mb-4">L'espace de gestion de votre boutique</p><p className="font-serif text-5xl xl:text-6xl leading-[1.08]">La mode,<br/>en toute simplicité.</p><p className="mt-5 text-white/90 text-sm max-w-sm">Gérez votre catalogue et vos commandes dans un espace dédié à votre activité.</p></div>
     </div>
   </section>
   <section className="flex min-h-screen items-center justify-center px-6 py-12 md:px-12">
     <div className="w-full max-w-[420px]">
       <div className="mb-12"><p className="font-serif text-3xl tracking-wide text-[#5b3d2d]">NOURA AÏCHA<span className="text-[#b8876f]">.</span></p><p className="text-[10px] uppercase tracking-[.25em] text-[#8b786a] mt-2">Boutique & administration</p></div>
       <h1 className="font-serif text-5xl text-[#2e2722] leading-tight">Bienvenue.</h1><p className="text-sm text-[#766a61] mt-3">Connectez-vous pour accéder à votre espace de gestion.</p>
       <form onSubmit={enter} className="mt-8 space-y-5">
         <label className="block text-sm font-medium text-[#493c32]">Adresse e-mail<input name="email" type="email" autoComplete="username" required placeholder="vous@exemple.com" className="mt-2 block w-full rounded-lg border border-[#d8c8bb] bg-white px-4 py-3.5 outline-none focus:border-[#895943] focus:ring-2 focus:ring-[#d6b7a4]/40" /></label>
         <label className="block text-sm font-medium text-[#493c32]">Mot de passe<div className="relative mt-2"><input name="password" type={showPassword?"text":"password"} autoComplete="current-password" required placeholder="Votre mot de passe" className="block w-full rounded-lg border border-[#d8c8bb] bg-white px-4 py-3.5 pr-12 outline-none focus:border-[#895943] focus:ring-2 focus:ring-[#d6b7a4]/40"/><button type="button" aria-label={showPassword?"Masquer le mot de passe":"Afficher le mot de passe"} onClick={()=>setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8b786a]">{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></label>
         {error&&<p role="alert" className="rounded-lg bg-[#fff0eb] px-3 py-2 text-sm text-[#9b4838]">{error}</p>}
         <button disabled={busy} className="w-full rounded-lg bg-[#6e4937] hover:bg-[#533628] py-3.5 text-white font-medium flex justify-center items-center gap-2 transition-colors disabled:opacity-70">{busy?"Connexion…":"Se connecter"}<ArrowRight size={17}/></button>
       </form>
       {managedAdminEnabled&&<AdminAccountHelp/>}
       <p className="mt-8 text-xs leading-relaxed text-[#89786a]">{managedAdminEnabled?"Espace privé. Utilisez uniquement votre compte administrateur autorisé.":"Espace de démonstration. Utilisez uniquement les identifiants fictifs affichés dans le terminal au lancement."}</p>
       <a href="/boutique" className="inline-flex items-center gap-2 text-sm text-[#895943] mt-8">Retour à la boutique <ArrowUpRight size={15}/></a>
     </div>
   </section>
 </main>;
 const fmtDate=(value:string)=>new Date(value).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"});
 const today=new Date(); const activityDays=Array.from({length:period},(_,i)=>{const d=new Date(today);d.setDate(today.getDate()-period+1+i);const key=d.toLocaleDateString("fr-CA");return{key,label:d.toLocaleDateString("fr-FR",{day:"numeric",month:"short"}),count:list.filter(o=>new Date(o.createdAt).toLocaleDateString("fr-CA")===key).length};});
 const maxActivity=Math.max(2,Math.ceil(Math.max(...activityDays.map(d=>d.count))/2)*2);
 const pending=list.filter(o=>o.orderStatus==="pending_confirmation").length;
 const paid=list.filter(o=>o.paymentStatus==="paid").reduce((sum,o)=>sum+(o.totalFcfa??0),0);
 const ordered=list.filter(o=>o.orderStatus!=="cancelled").reduce((sum,o)=>sum+(o.totalFcfa??o.subtotalFcfa),0);
 const openFees=list.filter(o=>o.totalFcfa===null&&o.orderStatus!=="cancelled").length;
 const published=catalog.products.filter(p=>p.published).length;
 const visible=list.filter(o=>(orderFilter==="all"||o.orderStatus===orderFilter)&&[o.customerName,o.id,o.phone,orderLabels[o.orderStatus]].some(x=>x.toLowerCase().includes(filter.toLowerCase())));
 const statuses=(Object.keys(orderLabels) as (keyof typeof orderLabels)[]).map((key,i)=>({key,label:orderLabels[key],count:list.filter(o=>o.orderStatus===key).length,color:["#b27e58","#72846b","#9b7371","#5f7774"][i]}));
 const subtitle:Record<Tab,string>={overview:"Pilotez les commandes et le catalogue depuis votre espace.",orders:"Suivez chaque commande, du panier à la réception.",products:"Gérez les pièces et la visibilité de votre boutique.",categories:"Organisez votre catalogue par type de produit.",collections:"Construisez des ensembles cohérents pour vos clients.",settings:"Configurez les informations qui apparaissent sur votre boutique."};
 function change(next:Tab){navigate(pathMap[next]);if(next==="overview")void reload(code);}
 function statusBadge(o:Order){return <span className={"na-pill na-status-"+o.orderStatus}><i/> {orderLabels[o.orderStatus]}</span>}
 function ordersView(rows:Order[],compact=false){return <section className="na-panel na-order-panel">
   <div className="na-panel-heading"><div><p className="na-kicker">Suivi des ventes</p><h2>{compact?"Dernières commandes":"Commandes récentes"}</h2><p>{compact?"Un aperçu de l’activité récente.":"Les 30 dernières commandes sont affichées."}</p></div>{compact?<button onClick={()=>change("orders")} className="na-text-button">Voir tout <ChevronRight size={16}/></button>:<span className="na-count">{rows.length} résultat(s)</span>}</div>
   {!compact&&<div className="na-toolbar"><label className="na-search"><Search size={17}/><input aria-label="Rechercher une commande" placeholder="Client, référence, téléphone" value={filter} onChange={e=>setFilter(e.target.value)}/></label><label className="na-filter"><SlidersHorizontal size={16}/><select aria-label="Filtrer par statut" value={orderFilter} onChange={e=>setOrderFilter(e.target.value)}><option value="all">Tous les statuts</option>{statuses.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>{(filter||orderFilter!=="all")&&<button className="na-text-button" onClick={()=>{setFilter("");setOrderFilter("all");}}>Réinitialiser</button>}</div>}
   {!rows.length?<div className="na-empty"><ClipboardList size={32}/><h3>{filter||orderFilter!=="all"?"Aucun résultat":"Aucune commande"}</h3><p>{filter||orderFilter!=="all"?"Modifiez vos filtres pour afficher davantage de commandes.":"Les nouvelles commandes apparaîtront ici."}</p></div>:<div className="na-table-scroll"><table className="na-table"><thead><tr>{["Commande / Client","Réception","Montant","Statut","Paiement",""].map((x,i)=><th key={i}>{x}</th>)}</tr></thead><tbody>{rows.map(o=><tr key={o.id}><td><span className="na-order-client"><span className="na-avatar">{o.customerName.split(" ").slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span><span><strong>{o.customerName}</strong><small>#{o.id.slice(0,8)} · {fmtDate(o.createdAt)}</small></span></span></td><td>{o.fulfillment==="pickup"?"Retrait":"Livraison"}</td><td><strong>{fcfa(o.totalFcfa??o.subtotalFcfa)}</strong>{o.totalFcfa===null&&<small>+ frais à définir</small>}</td><td>{statusBadge(o)}</td><td><span className={"na-payment na-payment-"+o.paymentStatus}>{paymentLabels[o.paymentStatus]}</span></td><td><button className="na-detail-button" onClick={()=>navigate("/admin/commandes/"+o.id)}>Détails <ChevronRight size={14}/></button></td></tr>)}</tbody></table></div>}
 </section>;}
 const metrics=[
  {label:"Commandes",value:String(list.length),note:"30 dernières au maximum",icon:ClipboardList},
  {label:"À confirmer",value:String(pending),note:"Commandes en attente",icon:Clock3},
  {label:"Valeur commandée",value:fcfa(ordered),note:openFees?openFees+" livraison(s) aux frais à définir":"Hors commandes annulées",icon:TrendingUp},
  {label:"Encaissements",value:fcfa(paid),note:"Paiements confirmés uniquement",icon:Wallet},
 ];
 return <div className="na-admin">
   <aside className="na-sidebar">
     <div className="na-brand"><img className="na-brand-logo" src="/logo-noura.png" alt="Noura"/><div><strong>Administration</strong><small>AÏCHA BOUTIQUE</small></div></div>
     <p className="na-nav-label">GESTION</p><nav aria-label="Navigation admin" className="na-nav">{sections.map(({key,label,icon:Icon})=><button key={key} type="button" onClick={()=>change(key)} aria-current={tab===key?"page":undefined}><Icon size={19} strokeWidth={1.7}/><span>{label}</span>{tab===key&&<span className="na-nav-dot"/>}</button>)}</nav>
     <div className="na-sidebar-bottom"><div className="na-demo"><i/> {managedAdminEnabled?"Préproduction privée":"Démonstration locale"}</div><a href="/boutique" target="_blank" rel="noreferrer" className="na-side-link"><ArrowUpRight size={17}/> Voir la boutique</a><button onClick={close} disabled={busy} className="na-side-link"><LogOut size={17}/> Déconnexion</button></div>
   </aside>
   <main className="na-main">
    <header className="na-topline"><span>Administration <ChevronRight size={13}/> {sections.find(s=>s.key===tab)?.label}</span><span className="na-top-date"><CalendarDays size={15}/> {today.toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"})}</span><span className="na-profile" aria-label="Administrateur">NA</span></header>
    <header className="na-page-title"><div><p className="na-kicker">{detail?"Suivi de commande":tab==="overview"?"Tableau de bord":"Votre espace de gestion"}</p><h1>{detail?"Détail commande":sections.find(s=>s.key===tab)?.label}</h1><p>{subtitle[tab]}</p></div>{tab==="overview"||tab==="orders"?<button onClick={()=>{void reload(code);if(detail)setDetailRevision(n=>n+1)}} disabled={busy} className="na-secondary"><RefreshCw size={17} className={busy?"animate-spin":""}/><span>{busy?"Chargement…":"Actualiser"}</span></button>:null}</header>
    {versionWarning&&<div role="alert" className="na-alert"><strong>Ancienne version du serveur local.</strong> Fermez la démonstration dans son terminal (Entrée), relancez le lanceur actualisé puis ouvrez le nouveau lien Admin affiché.</div>}
    {error&&<p role="alert" className="na-alert">{error}</p>}
    {!detail&&tab==="overview"&&<>
      <div className="na-welcome"><div><p className="na-kicker">Bonjour, Noura.</p><h2>Votre boutique, en un coup d’œil.</h2><p>{pending===0?"Vous êtes à jour sur vos commandes.":pending+" commande(s) attendent votre confirmation."} Retrouvez vos priorités du jour.</p></div><button className="na-primary" onClick={()=>change("orders")}>Voir les commandes <ArrowRight size={17}/></button></div>
      <div className="na-metrics">{metrics.map(({label,value,note,icon:Icon})=><article key={label} className="na-metric"><div><span>{label}</span><Icon size={19} strokeWidth={1.65}/></div><p>{value}</p><small>{note}</small></article>)}</div>
      <div className="na-charts"><section className="na-panel na-activity"><div className="na-panel-heading"><div><p className="na-kicker">Activité</p><h2>Commandes par jour</h2><p>Données des commandes visibles, sans extrapolation.</p></div><select className="na-input na-period" aria-label="Période du graphique" value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={7}>7 jours</option><option value={14}>14 jours</option></select></div>
      <div className="na-chart" role="img" aria-label={activityDays.map(d=>d.label+": "+d.count+" commande(s)").join(", ")}><div className="na-chart-scale">{[maxActivity,Math.ceil(maxActivity/2),0].map((n,i)=><span key={i}>{n}</span>)}</div><div className="na-chart-plot"><div className="na-grid-lines"><i/><i/><i/></div>{activityDays.map((d,i)=><div key={d.key} className="na-chart-column"><div className="na-chart-bar" title={d.count+" commande(s)"} style={{height:d.count?Math.max(5,d.count/maxActivity*100)+"%":"3px",background:d.count?"#9c6b53":"#ded3c9"}}>{d.count>0&&<span>{d.count}</span>}</div>{(period===7||i%2===0||i===period-1)&&<small>{d.label}</small>}</div>)}</div></div>
      <div className="na-chart-foot"><span><i/> Commandes reçues</span><span>{activityDays.reduce((s,d)=>s+d.count,0)} sur la période</span></div></section>
      <section className="na-panel na-status-panel"><div className="na-panel-heading"><div><p className="na-kicker">Pipeline</p><h2>Statuts de commande</h2><p>Répartition des commandes visibles.</p></div></div><div className="na-status-chart"><div className="na-donut" style={{background:list.length?"conic-gradient("+statuses.map((s,i)=>{const before=statuses.slice(0,i).reduce((sum,x)=>sum+x.count,0);return s.color+" "+before/list.length*100+"% "+(before+s.count)/list.length*100+"%"}).join(",")+")":"#eee7df"}}><div><strong>{list.length}</strong><small>commandes</small></div></div><ul>{statuses.map(s=><li key={s.key}><i style={{background:s.color}}/><span>{s.label}</span><strong>{s.count}</strong></li>)}</ul></div><div className="na-chart-foot">Les statuts reflètent uniquement les données de la démo.</div></section></div>
      {ordersView(list.slice(0,5),true)}
      <section className="na-panel"><div className="na-panel-heading"><div><p className="na-kicker">Accès rapides</p><h2>Votre catalogue</h2><p>{published} produit(s) publié(s), {catalog.products.length-published} brouillon(s).</p></div></div><div className="na-quick-links">{([["products","Produits",catalog.products.length,ShoppingBag],["categories","Catégories",catalog.categories.length,Boxes],["collections","Collections",catalog.collections.length,Package]] as const).map(([key,label,count,Icon])=><button key={key} onClick={()=>change(key)}><Icon size={24}/><span><strong>{label}</strong><small>{count} entrée(s)</small></span><ChevronRight size={18}/></button>)}</div></section>
    </>}
    {detail?<section className="na-order-detail"><Link to="/admin/commandes" className="na-text-button"><ArrowLeft size={17}/>Retour aux commandes</Link>{detailStatus==="loading"?<div className="na-panel na-empty" role="status"><RefreshCw className="animate-spin"/> Chargement de la commande…</div>:!selected?<div className="na-panel na-empty"><h2>{detailStatus==="missing"?"Commande introuvable":"Impossible de charger la commande"}</h2><p>{detailStatus==="missing"?"Revenez à la liste des commandes.":"Vérifiez que vous utilisez le nouveau lien Admin de votre démonstration."}</p></div>:<><div className="na-panel na-detail-heading"><div><p className="na-kicker">Commande #{selected.id.slice(0,8)}</p><h2>Commande de {selected.customerName}</h2><p>{fmtDate(selected.createdAt)} · {new Date(selected.createdAt).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</p><small className="break-all">Référence : {selected.id}</small></div>{statusBadge(selected)}</div><div className="na-detail-grid"><div className="na-panel na-detail-items"><div className="na-panel-heading"><div><p className="na-kicker">Contenu</p><h2>Articles commandés</h2><p>{selected.items.reduce((n,i)=>n+i.quantity,0)} article(s)</p></div></div>{selected.items.map(i=><div className="na-order-item" key={i.id}>{i.photo?<img src={i.photo} alt=""/>:<span className="na-photo-placeholder"><Package size={20}/></span>}<div><strong>{i.name}</strong><small>{i.quantity} × {fcfa(i.unitPriceFcfa)}</small></div><strong>{fcfa(i.quantity*i.unitPriceFcfa)}</strong></div>)}<div className="na-order-total"><div><span>Sous-total</span><strong>{fcfa(selected.subtotalFcfa)}</strong></div><div><span>Frais de livraison</span><strong>{selected.deliveryFeeFcfa==null?(selected.fulfillment==="pickup"?"0 FCFA":"À confirmer"):fcfa(selected.deliveryFeeFcfa)}</strong></div><div><span>Total</span><strong>{selected.totalFcfa===null?fcfa(selected.subtotalFcfa)+" + frais":fcfa(selected.totalFcfa)}</strong></div></div></div><div className="na-detail-meta"><div className="na-panel"><h3><Users size={18}/> Client</h3><p>{selected.customerName}</p><small>{selected.phone}</small></div><div className="na-panel"><h3><Package size={18}/> Réception</h3><p>{selected.fulfillment==="pickup"?"Retrait en boutique":"Livraison"}</p><small>{selected.fulfillment==="pickup"?"Lieu et consignes à confirmer":selected.deliveryAddress??"Adresse non renseignée"}</small></div><div className="na-panel"><h3><Wallet size={18}/> Paiement</h3><p>{selected.paymentMethod==="cash"?"Espèces":"Mobile Money"}</p><small>{paymentLabels[selected.paymentStatus]}</small></div></div></div></>}</section>:tab==="orders"&&ordersView(visible)}
    {!detail&&(tab==="products"||tab==="categories"||tab==="collections")&&<LocalCatalogAdmin key={tab} accessCode={code} initialKind={tab}/>}
    {!detail&&tab==="settings"&&<LocalShopSettings code={code}/>}
    <footer className="na-admin-footer"><span>Noura Aïcha • Administration</span><span>{managedAdminEnabled?"Préproduction · Aucun paiement réel":"Démonstration locale · Aucun paiement réel"}</span></footer>
   </main>
 </div>
}
