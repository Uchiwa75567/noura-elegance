import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import pg from "./backend/node_modules/pg/lib/index.js";

const root = process.cwd();
const name = "noura-browser-" + randomBytes(4).toString("hex");
const pass = randomBytes(16).toString("hex");
const token = randomBytes(32).toString("base64url");
const adminEmail="admin@noura.example.invalid";
const adminPassword=randomBytes(16).toString("base64url");
const salt=randomBytes(16);
const passwordHash=salt.toString("hex")+":"+scryptSync(adminPassword,salt,32).toString("hex");
const runDocker = (args) => execFileSync("docker",args,{encoding:"utf8",windowsHide:true,stdio:["ignore","pipe","pipe"]}).trim();
const sleep = ms => new Promise(r=>setTimeout(r,ms));
const port = async () => new Promise((resolve,reject)=>{const s=createServer();s.on("error",reject);s.listen(0,"127.0.0.1",()=>{const n=s.address().port;s.close(()=>resolve(n));});});
async function ready(url) { for(let i=0;i<80;i++){try{if((await fetch(url)).ok)return;}catch{} await sleep(250);}throw Error("Local server unavailable"); }
let browser, db, apiProcess, viteProcess, started=false;
try {
  execFileSync(process.execPath,["backend/node_modules/typescript/bin/tsc","--project","backend/tsconfig.json"],{cwd:root,windowsHide:true,stdio:"ignore"});
  runDocker(["run","--rm","-d","--name",name,"-e","POSTGRES_PASSWORD="+pass,"-e","POSTGRES_DB=noura_test","-p","127.0.0.1::5432","postgres:16"]);started=true;
  let pgPort = runDocker(["port",name,"5432/tcp"]).split(":").pop();
  const connection = "postgresql://postgres:"+pass+"@127.0.0.1:"+pgPort+"/noura_test";
  for(let i=0;i<40;i++){ const candidate=new pg.Client({connectionString:connection});try{ await candidate.connect();db=candidate;break; }catch{ await candidate.end().catch(()=>{});await sleep(400); } }
  assert.ok(db,"Test database unavailable");
  for(const m of ["001_catalog.sql","002_public_catalog.sql","003_orders.sql","004_shop_settings.sql"]) await db.query(await readFile("backend/migrations/"+m,"utf8"));
  const apiPort=await port(), frontPort=await port();
  const api="http://127.0.0.1:"+apiPort, front="http://127.0.0.1:"+frontPort;
  apiProcess=spawn(process.execPath,["backend/dist/server.js"],{cwd:root,env:{...process.env,NODE_ENV:"development",PORT:String(apiPort),DATABASE_URL:connection,LOCAL_CHECKOUT_DATABASE_URL:connection,LOCAL_ADMIN_TEST_TOKEN:token,LOCAL_ADMIN_TEST_PASSWORD_HASH:passwordHash,LOCAL_PHOTO_FIXTURE:"1",CORS_ORIGINS:front},windowsHide:true,stdio:"ignore"});
  viteProcess=spawn(process.execPath,["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port",String(frontPort),"--strictPort"],{cwd:root,env:{...process.env,NODE_ENV:"development",VITE_API_BASE_URL:api,VITE_LOCAL_CHECKOUT_URL:api},windowsHide:true,stdio:"ignore"});
  await ready(api+"/health"); await ready(front);
  const login=(password)=>fetch(api+"/api/v1/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:adminEmail,password})});
  assert.equal((await login("invalid-test-password")).status,401);
  const auth=await login(adminPassword); assert.equal(auth.status,200); assert.equal((await auth.json()).token,token);
  const headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  const put=async(path,body)=>{const r=await fetch(api+"/api/v1/admin/"+path,{method:"PUT",headers,body:JSON.stringify(body)});assert.equal(r.status,200);};
  await put("catalog/categories/test-hijab",{name:"Hijabs de test",position:0});
  await put("catalog/collections/test-collection",{name:"Collection de test",description:"Fictive",position:0});
  await put("catalog/products/hijab-test",{name:"Hijab de test",description:"Fictif",categoryId:"test-hijab",collectionId:"test-collection",priceFcfa:2000,sizes:["unique"],colors:["ocre"],isNew:false,position:0,published:true,imageUrl:"https://res.cloudinary.com/dlhosbgdy/image/upload/v1797814419/noura-aicha/photos/abayarose.jpg"});
  const demoMode=process.argv.includes("--demo"), checkDemo=process.argv.includes("--check-demo");
  if(demoMode || checkDemo){
    // Same isolated fixture as the browser test. Never use a real DB or known account.
    const catalog=await (await fetch(api+"/api/v1/catalog")).json();
    assert.equal(catalog.products.length,1);
    assert.equal(catalog.products[0].price,2000);
    // A richer interactive demo made solely of clearly fictitious sample data.
    await put("catalog/categories/test-robes",{name:"Robes de test",position:1});
    await put("catalog/collections/test-moderne",{name:"Collection moderne (démo)",description:"Fictive",position:1});
    await put("catalog/products/robe-test",{name:"Robe de test",description:"Produit fictif",categoryId:"test-robes",collectionId:"test-moderne",priceFcfa:8500,sizes:["M","L"],colors:["sauge"],isNew:true,position:1,published:true,imageUrl:"https://res.cloudinary.com/dlhosbgdy/image/upload/v1797814416/noura-aicha/photos/col-modern-robe-sauge.jpg"});
    await put("catalog/products/abaya-test",{name:"Abaya de test",description:"Produit fictif",categoryId:"test-robes",collectionId:"test-collection",priceFcfa:12000,sizes:["M","L"],colors:["noir"],isNew:true,position:2,published:true,imageUrl:"https://res.cloudinary.com/dlhosbgdy/image/upload/v1797814432/noura-aicha/photos/col-veiled-abaya-noire.jpg"});
    for(const [index,id,qty,fulfillment,payment] of [[1,"hijab-test",2,"pickup","cash"],[2,"robe-test",1,"delivery","mobile_money"],[3,"abaya-test",1,"pickup","cash"]]){
      const result=await fetch(api+"/api/v1/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:crypto.randomUUID(),name:"Client fictif "+index,phone:"+221770000000",fulfillment,address:fulfillment==="delivery"?"Adresse fictive de test":null,payment,items:[{id,quantity:qty}]})});assert.equal(result.status,201);
    }

    assert.equal((await fetch(api+"/api/v1/admin/orders")).status,401);
    assert.equal((await fetch(api+"/api/v1/admin/orders",{headers})).status,200);
    console.log("Démonstration v2 prête : 3 produits et 3 commandes fictives, aucun paiement, uniquement sur ce PC.");
    console.log("Boutique : "+front+"/boutique");
    console.log("Panier   : "+front+"/panier");
    console.log("Admin    : "+front+"/admin");
    if(checkDemo){
      assert.equal((await (await fetch(api+"/health")).json()).localDemoVersion,2);
      browser=await chromium.launch({channel:"msedge",headless:true});
      const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.route("**/*",route=>{const u=new URL(route.request().url());return ["127.0.0.1","res.cloudinary.com"].includes(u.hostname)?route.continue():route.abort();});const page=await ctx.newPage();
      const loginDemo=async()=>{await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);await page.getByRole("button",{name:"Se connecter"}).click();};
      await page.goto(front+"/admin");await loginDemo();await page.getByText("Client fictif 1",{exact:true}).waitFor();
      if(process.argv.includes("--visual")){const {mkdir}=await import("node:fs/promises");const tmp=process.env.TEMP||process.env.TMP;const folder=tmp+"/noura-admin-qa";await mkdir(folder,{recursive:true});const snap=(p,n)=>p.screenshot({path:folder+"/"+n+".png",fullPage:true});await snap(page,"mobile-dashboard");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));const desktop=await ctx.newPage();await desktop.setViewportSize({width:1440,height:1000});await desktop.goto(front+"/admin");await desktop.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);await desktop.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);await desktop.getByRole("button",{name:"Se connecter"}).click();await desktop.getByText("Client fictif 1",{exact:true}).waitFor();await snap(desktop,"desktop-dashboard");await desktop.getByRole("row").filter({hasText:"Client fictif 2"}).getByRole("button",{name:"Détails"}).click();await desktop.getByRole("heading",{name:"Commande de Client fictif 2"}).waitFor();await snap(desktop,"desktop-detail");await desktop.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Produits",exact:true}).click();await desktop.getByRole("button",{name:"Modifier Hijab de test",exact:true}).waitFor();await snap(desktop,"desktop-produits");await desktop.getByRole("button",{name:"Ajouter",exact:true}).click();await snap(desktop,"desktop-ajouter");await desktop.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Paramètres",exact:true}).click();await snap(desktop,"desktop-reglages");await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Produits",exact:true}).click();await page.getByRole("button",{name:"Ajouter",exact:true}).click();await snap(page,"mobile-ajouter");assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Vue d\x27ensemble",exact:true}).click();await page.getByText("Client fictif 1",{exact:true}).waitFor();await desktop.close();console.log("Captures QA : "+folder);}

      for(const n of [1,2,3]){await page.getByRole("row").filter({hasText:"Client fictif "+n}).getByRole("button",{name:"Détails"}).click();await page.getByRole("heading",{name:"Commande de Client fictif "+n}).waitFor();assert.match(page.url(),/\/admin\/commandes\/[a-f0-9-]+$/);if(n===2){await page.getByText("Adresse fictive de test",{exact:true}).waitFor();await page.reload();await loginDemo();await page.getByRole("heading",{name:"Commande de Client fictif 2"}).waitFor();}await page.getByRole("link",{name:"Retour aux commandes"}).click();await page.getByText("Client fictif "+n,{exact:true}).waitFor();}
      assert.equal(await page.getByText("Ancienne version du serveur local.",{exact:true}).count(),0); console.log("OK lanceur réel : détails des 3 commandes fictives, actualisation/reconnexion et retour.");
    }
    if(demoMode){
      if(!process.stdin.isTTY) throw Error("Lancez la démo depuis votre propre terminal interactif.");
      console.log("E-mail administrateur de test : "+adminEmail);
      console.log("Mot de passe administrateur temporaire : "+adminPassword);
      console.log("Gardez ce mot de passe privé. Appuyez sur Entrée pour arrêter et supprimer la base fictive.");
      const {createInterface}=await import("node:readline/promises");
      const input=createInterface({input:process.stdin,output:process.stdout});
      try{
        await new Promise(resolve=>{
          input.once("line",resolve);
          input.once("SIGINT",resolve);
          input.once("close",resolve);
        });
      } finally {input.close();}
    }
  } else {
  browser=await chromium.launch({channel:"msedge",headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route("**/*",route=>{const u=new URL(route.request().url());return ["127.0.0.1","res.cloudinary.com"].includes(u.hostname)?route.continue():route.abort();});
  const page=await context.newPage();
  if(process.argv.includes("--visual")){
    const desktop=await browser.newPage({viewport:{width:1440,height:900}});
    await desktop.goto(front+"/admin"); await desktop.getByRole("heading",{name:"Bienvenue."}).waitFor();
    await desktop.screenshot({path:(process.env.TEMP||process.env.TMP||".")+"/noura-login-review.png"});
    await desktop.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);
    await desktop.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);
    await desktop.getByRole("button",{name:"Se connecter"}).click();
    await desktop.getByRole("heading",{name:"Vue d'ensemble",exact:true}).waitFor();
    await desktop.screenshot({path:(process.env.TEMP||process.env.TMP||".")+"/noura-dashboard-review.png"}); await desktop.close();
  }
  await page.goto(front+"/boutique");
  await page.getByRole("heading",{name:"Hijab de test",exact:true}).waitFor();
  assert.equal(await page.getByRole("img",{name:"Hijab de test",exact:true}).getAttribute("src"),"https://res.cloudinary.com/dlhosbgdy/image/upload/v1797814419/noura-aicha/photos/abayarose.jpg");
  await page.getByRole("button",{name:"Ajouter Hijab de test au panier"}).click();
  await page.locator("a[href='/panier']:visible").first().click();
  await page.getByRole("button",{name:"Augmenter la quantité"}).click();
  await page.locator("input[name=name]").fill("Client fictif");
  await page.locator("input[name=phone]").fill("+221770000000");
  await page.locator("select[name=payment]").selectOption("cash");
  await page.getByRole("button",{name:"Envoyer la demande de commande"}).click();
  await page.getByRole("heading",{name:"Demande enregistrée"}).waitFor();
  assert.match(await page.getByRole("status").innerText(), /4\s*000 FCFA/);
  console.log("OK mobile: catalogue, photo URL, panier, quantité, commande retrait/espèces.");
  await page.goto(front+"/boutique");
  await page.getByRole("button",{name:"Ajouter Hijab de test au panier"}).click();
  await page.locator("a[href='/panier']:visible").first().click();
  await page.locator("input[name=name]").fill("Livraison fictive");
  await page.locator("input[name=phone]").fill("+221770000000");
  await page.locator("select[name=fulfillment]").selectOption("delivery");
  await page.locator("textarea[name=address]").fill("Adresse fictive");
  await page.locator("select[name=payment]").selectOption("mobile_money");
  await page.getByRole("button",{name:"Envoyer la demande de commande"}).click();
  await page.getByRole("heading",{name:"Demande enregistrée"}).waitFor();
  assert.match(await page.getByRole("status").innerText(),/Frais de livraison à confirmer/);
  console.log("OK mobile: livraison/Mobile Money sans paiement.");
  await page.goto(front+"/admin");
  await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);
  await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);
  await page.getByRole("button",{name:"Se connecter"}).click();
  await page.getByText("Client fictif",{exact:true}).waitFor();
  await page.getByText("Livraison fictive",{exact:true}).waitFor();
  const orderRows=page.getByRole("row").filter({hasText:"Livraison fictive"});await orderRows.getByRole("button",{name:"Détails"}).click();
  await page.getByRole("heading",{name:"Commande de Livraison fictive"}).waitFor();
  assert.match(page.url(),/\/admin\/commandes\/[a-f0-9-]+$/); await page.getByText("Adresse fictive",{exact:true}).waitFor();
  assert.equal(await page.getByText("Mobile Money",{exact:true}).count(),1);
  const orderUrl=page.url(),orderId=orderUrl.split("/").pop();assert.equal((await fetch(api+"/api/v1/admin/orders/"+orderId)).status,401);
  assert.equal((await fetch(api+"/api/v1/admin/orders/00000000-0000-0000-0000-000000000000",{headers})).status,404);
  await page.reload();await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);await page.getByRole("button",{name:"Se connecter"}).click();await page.getByRole("heading",{name:"Commande de Livraison fictive"}).waitFor();
  await page.getByRole("link",{name:"Retour aux commandes"}).click();await page.getByText("Livraison fictive",{exact:true}).waitFor();console.log("OK mobile: fiche dédiée, actualisation + authentification, navigation retour, API privée et 404.");
  await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Paramètres",exact:true}).click();
  await page.getByRole("heading",{name:"Coordonnées et réseaux"}).waitFor();
  await page.getByLabel("E-mail",{exact:true}).fill("test@example.invalid");
  await page.getByLabel("Adresse",{exact:true}).fill("Adresse test navigateur");
  await page.getByLabel("Lundi ouvert").check();await page.getByLabel("Lundi ouverture 1").fill("08:30");await page.getByLabel("Lundi fermeture 1").fill("17:00");
  await page.getByLabel("Mardi ouvert").check();await page.getByLabel("Mardi ouverture 1").fill("08:30");await page.getByLabel("Mardi fermeture 1").fill("17:00");
  await page.getByLabel("Instagram",{exact:true}).fill("https://www.instagram.com/noura_test/");
  await page.getByRole("button",{name:"Enregistrer les réglages"}).click();
  await page.getByText("Réglages enregistrés en local.").waitFor();
  await page.goto(front+"/contact");
  await page.getByText("Adresse test navigateur",{exact:true}).first().waitFor();
  assert.ok(await page.getByText("Adresse test navigateur",{exact:true}).count() >= 2);
  assert.ok(await page.getByText(/Lundi – Mardi : 08:30–17:00/).count()>=2);assert.ok(await page.locator("a[href=\"https://www.instagram.com/noura_test/\"]").count()>=2);
  const publicSettings=(await (await fetch(api+"/api/v1/settings")).json()).settings;assert.equal(publicSettings.weeklyHours[0][0].open,"08:30");
  console.log("OK admin commandes, réglages affichés Contact et footer.");
  await page.goto(front+"/admin");
  await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);
  await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);
  await page.getByRole("button",{name:"Se connecter"}).click();
  await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Produits",exact:true}).click();
  await page.getByRole("button",{name:"Modifier Hijab de test",exact:true}).click();
  assert.match(page.url(),/\/admin\/produits\/modifier\/hijab-test$/);assert.equal(await page.getByRole("table").count(),0);
  await page.locator("input[name=priceFcfa]").fill("3200");
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Rr8AAAAASUVORK5CYII=","base64");
  assert.equal((await fetch(api+"/api/v1/admin/catalog/photos",{method:"POST",headers:{"Content-Type":"image/png"},body:png})).status,401);
  assert.equal((await fetch(api+"/api/v1/admin/catalog/photos",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"image/png"},body:Buffer.alloc(20)})).status,400);
  await page.getByLabel("Choisir une photo").setInputFiles({name:"photo-test.png",mimeType:"image/png",buffer:png});await page.getByRole("img",{name:"Aperçu photo du produit"}).waitFor();
  await page.getByRole("button",{name:"Enregistrer",exact:true}).click();
  await page.getByText("Téléversement simulé en démo : illustration de test, pas de fichier envoyé sur Cloudinary.").waitFor();assert.match(page.url(),/\/admin\/produits$/);
  await page.goto(front+"/boutique");
  await page.getByRole("heading",{name:"Hijab de test",exact:true}).waitFor();
  assert.match(await page.getByText(/3\s*200 FCFA/).first().innerText(), /3\s*200 FCFA/);
  const img=page.getByRole("img",{name:"Hijab de test",exact:true});
  try { await img.scrollIntoViewIfNeeded(); await page.waitForFunction(()=>Array.from(document.images).some(i=>i.alt==="Hijab de test"&&i.complete&&i.naturalWidth>0),{},{timeout:10000});console.log("OK photo Cloudinary: chargement réel vérifié."); } catch { console.log("Photo Cloudinary: URL correcte, chargement réel non confirmé."); }
  await page.goto(front+"/admin");
  await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);
  await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);
  await page.getByRole("button",{name:"Se connecter"}).click();
  await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Produits",exact:true}).click();
  await page.getByRole("button",{name:"Ajouter",exact:true}).click();
  assert.match(page.url(),/\/admin\/produits\/nouveau$/);assert.equal(await page.getByRole("table").count(),0);
  await page.getByLabel("Identifiant",{exact:true}).fill("photo-test");await page.getByLabel("Nom",{exact:true}).fill("Produit photo fictif");await page.getByLabel("Description",{exact:true}).fill("Photo de test");await page.locator("select[name=categoryId]").selectOption("test-hijab");await page.locator("select[name=collectionId]").selectOption("test-collection");await page.locator("input[name=priceFcfa]").fill("1500");await page.locator("input[name=sizes]").fill("unique");await page.locator("input[name=colors]").fill("ocre");
  await page.getByLabel("Choisir une photo").setInputFiles({name:"photo-test.png",mimeType:"image/png",buffer:png});await page.getByRole("button",{name:"Enregistrer",exact:true}).click();await page.getByText("Téléversement simulé en démo : illustration de test, pas de fichier envoyé sur Cloudinary.").waitFor();await page.getByRole("button",{name:"Modifier Produit photo fictif",exact:true}).click();
  await page.getByRole("button",{name:"Retirer la photo",exact:true}).click();await page.getByRole("button",{name:"Enregistrer",exact:true}).click();await page.getByText("Modification enregistrée dans la base locale.").waitFor();
  const created=await (await fetch(api+"/api/v1/admin/catalog",{headers})).json();assert.equal(created.products.find(x=>x.id==="photo-test").imageUrl,null);assert.equal(created.products.find(x=>x.id==="photo-test").published,false);
  console.log("OK ajout produit brouillon, image de test puis retrait de la référence.");
  assert.match(page.url(),/\/admin\/produits$/);
  for(const [section,base,key,name] of [["Catégories","categories","nouvelle-categorie","Catégorie ajoutée"],["Collections","collections","nouvelle-collection","Collection ajoutée"]]){
    await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:section,exact:true}).click();await page.getByRole("button",{name:"Ajouter",exact:true}).click();assert.ok(page.url().endsWith("/admin/"+base+"/nouveau"));assert.equal(await page.getByRole("table").count(),0);
    await page.getByLabel("Identifiant",{exact:true}).fill(key);await page.getByLabel("Nom",{exact:true}).fill(name);if(base==="collections")await page.getByLabel("Description",{exact:true}).fill("Description de test");await page.getByRole("button",{name:"Enregistrer",exact:true}).click();await page.getByRole("row").filter({hasText:name}).waitFor();assert.ok(page.url().endsWith("/admin/"+base));
    await page.getByRole("button",{name:"Modifier "+name,exact:true}).click();assert.ok(page.url().endsWith("/modifier/"+key));await page.getByLabel("Nom",{exact:true}).fill(name+" modifiée");await page.getByRole("button",{name:"Enregistrer",exact:true}).click();await page.getByRole("row").filter({hasText:name+" modifiée"}).waitFor();assert.ok(page.url().endsWith("/admin/"+base));
    await page.getByRole("button",{name:"Ajouter",exact:true}).click();await page.getByRole("button",{name:"Annuler",exact:true}).click();assert.ok(page.url().endsWith("/admin/"+base));
  }console.log("OK navigation catalogue : pages autonomes ajout/édition/annulation produits, catégories et collections.");
  await page.getByRole("navigation",{name:"Navigation admin"}).getByRole("button",{name:"Produits",exact:true}).click();
  await page.getByRole("button",{name:"Modifier Hijab de test",exact:true}).click();
  page.once("dialog", dialog=>dialog.accept());
  await page.getByRole("button",{name:"Retirer",exact:true}).click();
  await page.getByText("Modification enregistrée dans la base locale.").waitFor();
  await page.goto(front+"/boutique");
  await page.getByText("Aucun article trouvé.").waitFor();
  assert.equal(await page.getByRole("heading",{name:"Hijab de test",exact:true}).count(),0);
  const removed=await (await fetch(api+"/api/v1/catalog")).json();
  assert.equal(removed.products.length,0);
  console.log("OK admin catalogue navigateur: prix modifié, retrait et boutique vide sans fallback.");

  await page.goto(front+"/admin");await page.getByLabel("Adresse e-mail",{exact:true}).fill(adminEmail);await page.getByLabel("Mot de passe",{exact:true}).fill(adminPassword);await page.getByRole("button",{name:"Se connecter"}).click();await page.getByRole("heading",{name:"Vue d’ensemble",exact:false}).count();await page.getByRole("button",{name:"Déconnexion",exact:true}).click();await page.getByRole("heading",{name:"Bienvenue."}).waitFor();
  const {rows}=await db.query("SELECT payment_status,order_status,total_fcfa FROM checkout.orders ORDER BY created_at");
  assert.equal(rows.length,2);assert.ok(rows.every(r=>r.payment_status==="pending"&&r.order_status==="pending_confirmation"));assert.equal(rows[0].total_fcfa,4000);assert.equal(rows[1].total_fcfa,null);
  console.log("OK PostgreSQL: exactement deux commandes fictives en attente.");
  }

} finally {
  await browser?.close().catch(()=>{});
  apiProcess?.kill();viteProcess?.kill();
  await db?.end().catch(()=>{});
  if(started)runDocker(["stop",name]);
}
