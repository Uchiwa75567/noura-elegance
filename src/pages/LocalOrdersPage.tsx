import { useState, type FormEvent } from "react";
import { Activity, ArrowRight, Eye, EyeOff, ArrowUpRight, Boxes, ChevronRight, ClipboardList, LayoutDashboard, LogOut, Package, RefreshCw, Settings, ShoppingBag, Wallet } from "lucide-react";
import { z } from "zod";
import { photoUrls } from "@/data/photos";
import LocalCatalogAdmin from "@/components/LocalCatalogAdmin";
import LocalShopSettings from "@/components/LocalShopSettings";
import { localCheckoutApi } from "@/components/LocalCheckoutForm";

const orders = z.object({ orders: z.array(z.object({
  id: z.string().uuid(), createdAt: z.string().datetime(), customerName: z.string(), phone: z.string(),
  fulfillment: z.enum(["pickup", "delivery"]), deliveryAddress: z.string().nullable(),
  paymentMethod: z.enum(["cash", "mobile_money"]), paymentStatus: z.enum(["pending", "paid", "failed"]),
  orderStatus: z.enum(["pending_confirmation", "confirmed", "cancelled", "fulfilled"]),
  subtotalFcfa: z.number().int(), totalFcfa: z.number().int().nullable(),
  items: z.array(z.object({ id: z.string(), name: z.string(), unitPriceFcfa: z.number().int(), quantity: z.number().int() })),
})) });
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
 const [tab,setTab]=useState<Tab>("overview");
 const [detail,setDetail]=useState<string|null>(null);
 const [filter,setFilter]=useState("");
 async function reload(secret:string){
   if(!localCheckoutApi||busy)return;
   setBusy(true);setError("");
   try {
     const options={headers:{Authorization:"Bearer "+secret},cache:"no-store" as const,signal:AbortSignal.timeout(10000)};
     const [a,b]=await Promise.all([fetch(localCheckoutApi+"/api/v1/admin/orders",options),fetch(localCheckoutApi+"/api/v1/admin/catalog",options)]);
     if(a.status===401||b.status===401){setCode("");setList(null);setCatalog(null);setError("Session de démonstration invalide.");return;}
     if(!a.ok||!b.ok)throw Error("Read failed");
     setList(orders.parse(await a.json()).orders);setCatalog(catalogShape.parse(await b.json()));setCode(secret);
   }catch{setError("Impossible de charger les données locales.");}finally{setBusy(false);}
 }
 async function enter(event:FormEvent<HTMLFormElement>){
   event.preventDefault(); if(!localCheckoutApi||busy)return;
   const form=event.currentTarget; const data=new FormData(form);setBusy(true);setError("");
   try{
     const response=await fetch(localCheckoutApi+"/api/v1/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:String(data.get("email")??""),password:String(data.get("password")??"")}),signal:AbortSignal.timeout(10000)});
     form.reset();setShowPassword(false);
     if(response.status===401){setError("Adresse e-mail ou mot de passe incorrect.");return;}
     if(response.status===429){setError("Trop de tentatives. Réessayez dans une minute.");return;}
     if(!response.ok){setError("Connexion indisponible. Relancez la démonstration avec le lanceur actualisé.");return;}
     const result=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).parse(await response.json());
     await reload(result.token);
   }catch{setError("Impossible de contacter le serveur de connexion.");}finally{setBusy(false);}
 }
 function close(){setCode("");setList(null);setCatalog(null);setDetail(null);setTab("overview");setError("");}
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
       <p className="mt-8 text-xs leading-relaxed text-[#89786a]">Espace de démonstration. Utilisez uniquement les identifiants fictifs affichés dans le terminal au lancement.</p>
       <a href="/boutique" className="inline-flex items-center gap-2 text-sm text-[#895943] mt-8">Retour à la boutique <ArrowUpRight size={15}/></a>
     </div>
   </section>
 </main>;
 const activityDays=Array.from({length:7},(_,index)=>{const d=new Date(); d.setDate(d.getDate()-6+index); const key=d.toLocaleDateString("fr-CA"); return {key,label:d.toLocaleDateString("fr-FR",{weekday:"short"}),count:list.filter(o=>new Date(o.createdAt).toLocaleDateString("fr-CA")===key).length};});
 const maxActivity=Math.max(1,...activityDays.map(d=>d.count));
 const pending=list.filter(o=>o.orderStatus==="pending_confirmation").length;
 const paid=list.filter(o=>o.paymentStatus==="paid").reduce((sum,o)=>sum+(o.totalFcfa??0),0);
 const visible=list.filter(o=>[o.customerName,o.id,orderLabels[o.orderStatus]].some(x=>x.toLowerCase().includes(filter.toLowerCase())));
 const cards=[{label:"Commandes récentes",value:String(list.length),icon:ClipboardList,caption:"30 dernières au maximum"},{label:"À confirmer",value:String(pending),icon:Activity,caption:"Parmi les commandes visibles"},{label:"Produits publiés",value:String(catalog.products.filter(p=>p.published).length),icon:ShoppingBag,caption:"Catalogue local"},{label:"Montants encaissés",value:fcfa(paid),icon:Wallet,caption:"Paiements confirmés uniquement"}];
 function change(next:Tab){setTab(next);setDetail(null);if(next==="overview")void reload(code);}
 function ordersView(rows:Order[],compact=false){return <section className="rounded-xl border bg-white">
   <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b"><div><h2 className="font-sans font-semibold text-lg">{compact?"Dernières commandes":"Toutes les commandes récentes"}</h2><p className="text-xs text-muted-foreground mt-1">Demandes enregistrées dans la base locale.</p></div>{compact?<button onClick={()=>change("orders")} className="text-sm text-[#895943] font-medium inline-flex items-center gap-1">Voir tout <ChevronRight size={15}/></button>:<input aria-label="Rechercher une commande" placeholder="Rechercher…" value={filter} onChange={e=>setFilter(e.target.value)} className="rounded-lg border px-3 py-2 text-sm w-full sm:w-56"/>}</div>
   {!rows.length?<div className="text-center py-12 px-5"><ClipboardList className="mx-auto text-[#b8876f] mb-3"/><p className="font-medium">{filter?"Aucun résultat":"Aucune commande enregistrée."}</p><p className="text-sm text-muted-foreground mt-1">Les nouvelles commandes apparaîtront ici.</p></div>:<div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[590px]"><thead className="text-xs text-muted-foreground bg-[#faf8f5]"><tr>{["Client","Réception","Total","Statut","Paiement",""].map(x=><th key={x} className="px-5 py-3 font-medium">{x}</th>)}</tr></thead><tbody>{rows.map(o=><tr key={o.id} className="border-t"><td className="px-5 py-3"><p className="font-medium">{o.customerName}</p><p className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleDateString("fr-FR")}</p></td><td className="px-5 py-3">{o.fulfillment==="pickup"?"Retrait":"Livraison"}</td><td className="px-5 py-3">{o.totalFcfa===null?fcfa(o.subtotalFcfa)+" + frais":fcfa(o.totalFcfa)}</td><td className="px-5 py-3"><span className="rounded-full bg-[#f3e7dc] text-[#784d37] px-2 py-1 whitespace-nowrap text-xs">{orderLabels[o.orderStatus]}</span></td><td className="px-5 py-3">{paymentLabels[o.paymentStatus]}</td><td className="px-5 py-3"><button className="text-[#895943]" onClick={()=>{setDetail(o.id);setTab("orders");}}>Détails</button></td></tr>)}</tbody></table></div>}
 </section>;}
 const selected=list.find(o=>o.id===detail);
 return <div className="min-h-screen bg-[#f8f6f1] text-[#28231f] md:grid md:grid-cols-[240px_1fr]">
   <aside className="bg-white border-r px-5 py-6 md:sticky md:top-0 md:h-screen"><div className="mb-6"><p className="text-xs text-[#895943] uppercase tracking-[.24em]">Noura</p><p className="font-serif text-3xl">Aïcha<span className="text-[#ad7c64]">.</span></p><p className="text-xs text-muted-foreground">Administration boutique</p></div>
     <nav aria-label="Navigation admin" className="flex gap-1 overflow-auto md:flex-col">{sections.map(({key,label,icon:Icon})=><button key={key} type="button" onClick={()=>change(key)} aria-current={tab===key?"page":undefined} className={"flex items-center gap-3 px-3 py-3 rounded-lg text-sm shrink-0 text-left "+(tab===key?"bg-[#f1e4da] text-[#754a36] font-semibold":"text-[#645c56] hover:bg-[#f7f4ef]")}><Icon size={18}/>{label}</button>)}</nav>
     <div className="mt-7 flex md:flex-col gap-2"><a href="/boutique" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-sm px-3 py-2 text-[#895943]">Voir la boutique <ArrowUpRight size={15}/></a><button onClick={close} disabled={busy} className="inline-flex items-center gap-2 text-sm px-3 py-2 text-muted-foreground"><LogOut size={16}/> Déconnexion</button></div>
   </aside>
   <main className="min-w-0 p-5 md:p-8 space-y-6">
     <header className="flex items-start justify-between gap-4"><div><p className="text-xs tracking-widest uppercase text-[#895943] font-medium">Gestion boutique · démonstration</p><h1 className="font-serif text-4xl md:text-5xl mt-2">{sections.find(s=>s.key===tab)?.label}</h1><p className="text-sm text-muted-foreground mt-2">Suivez et organisez votre activité.</p></div><button onClick={()=>void reload(code)} disabled={busy} className="rounded-lg bg-white border px-3 py-2 inline-flex gap-2 items-center text-sm"><RefreshCw size={15}/><span className="hidden sm:inline">{busy?"Chargement…":"Actualiser"}</span></button></header>
     {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
     {tab==="overview"&&<><div className="grid grid-cols-2 xl:grid-cols-4 gap-3">{cards.map(({label,value,icon:Icon,caption})=><article key={label} className="rounded-xl border bg-white p-4 md:p-5"><div className="flex justify-between gap-2 text-sm text-muted-foreground">{label}<Icon size={18} className="text-[#a4755d] shrink-0"/></div><p className="font-sans font-semibold text-2xl leading-tight mt-5">{value}</p><p className="text-xs text-muted-foreground mt-2">{caption}</p></article>)}</div><div className="grid xl:grid-cols-[1.6fr_1fr] gap-4">
       <section className="rounded-xl border bg-white p-5"><div className="flex items-center justify-between"><div><h2 className="font-sans font-semibold text-lg">Activité des commandes</h2><p className="text-xs text-muted-foreground mt-1">7 derniers jours · commandes visibles</p></div><Activity className="text-[#a4755d]" size={20}/></div><div className="mt-6 grid grid-cols-7 items-end gap-2 h-44">{activityDays.map(day=><div key={day.key} className="h-full flex flex-col justify-end items-center gap-2"><span className="text-xs font-medium">{day.count}</span><div className="w-full bg-[#f7f3ee] rounded-t-md flex items-end" style={{height:"115px"}}><div className="w-full rounded-t-md bg-[#a87962]" style={{height:day.count?Math.max(8,day.count/maxActivity*100)+"%":"0%"}}/></div><span className="text-[10px] text-muted-foreground">{day.label}</span></div>)}</div></section>
       <section className="rounded-xl border bg-white p-5"><h2 className="font-sans font-semibold text-lg">Modes de réception</h2><p className="text-xs text-muted-foreground mt-1">Répartition des commandes récentes</p><div className="space-y-5 mt-7">{(["pickup","delivery"] as const).map(mode=>{const n=list.filter(o=>o.fulfillment===mode).length;return <div key={mode}><div className="flex justify-between text-sm"><span>{mode==="pickup"?"Retrait":"Livraison"}</span><span className="font-semibold">{n}</span></div><div className="h-2 bg-[#f1e9df] rounded-full mt-2 overflow-hidden"><div className="h-full bg-[#a87962]" style={{width:(list.length?n/list.length*100:0)+"%"}}/></div></div>})}</div><div className="border-t mt-7 pt-4 text-xs text-muted-foreground">Les montants de livraison restent à confirmer avant validation.</div></section>
     </div>{ordersView(list.slice(0,5),true)}<section className="bg-white rounded-xl border p-5"><h2 className="font-sans font-semibold text-lg">Gestion du catalogue</h2><div className="grid sm:grid-cols-3 mt-4 gap-3">{([["products","Produits",catalog.products.length],["categories","Catégories",catalog.categories.length],["collections","Collections",catalog.collections.length]] as const).map(([k,label,n])=><button key={k} onClick={()=>change(k)} className="text-left rounded-lg border p-4 hover:bg-[#faf8f5]"><span className="text-sm">{label}</span><span className="block text-xl font-semibold mt-2">{n}</span></button>)}</div></section></>}
     {tab==="orders"&&<>{ordersView(visible)}{selected&&<section className="bg-white rounded-xl border p-5"><div className="flex justify-between"><h2 className="font-sans font-semibold">{selected.customerName} · {orderLabels[selected.orderStatus]}</h2><button onClick={()=>setDetail(null)}>Fermer</button></div><p className="text-xs text-muted-foreground break-words mt-2">{selected.id}</p><p className="mt-3">{selected.fulfillment==="pickup"?"Retrait":"Livraison : "+(selected.deliveryAddress??"Adresse non renseignée")} · {selected.phone}</p><ul className="mt-3 list-disc pl-5">{selected.items.map(i=><li key={i.id}>{i.name} × {i.quantity} · {fcfa(i.unitPriceFcfa)}</li>)}</ul><p className="mt-3">{selected.totalFcfa===null?"Frais à confirmer":fcfa(selected.totalFcfa)} · {selected.paymentMethod==="cash"?"Espèces":"Mobile Money"}</p></section>}</>}
     {(tab==="products"||tab==="categories"||tab==="collections")&&<LocalCatalogAdmin key={tab} accessCode={code} initialKind={tab}/>}
     {tab==="settings"&&<section className="rounded-xl border bg-white p-5"><LocalShopSettings code={code}/></section>}
     <p className="text-xs text-muted-foreground">Environnement de démonstration local. Aucun paiement réel.</p>
   </main>
 </div>
}
