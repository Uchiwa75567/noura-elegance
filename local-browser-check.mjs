import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import pg from "./backend/node_modules/pg/lib/index.js";

const root = process.cwd();
const name = "noura-browser-" + randomBytes(4).toString("hex");
const pass = randomBytes(16).toString("hex");
const token = randomBytes(32).toString("base64url");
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
  apiProcess=spawn(process.execPath,["backend/dist/server.js"],{cwd:root,env:{...process.env,NODE_ENV:"development",PORT:String(apiPort),DATABASE_URL:connection,LOCAL_CHECKOUT_DATABASE_URL:connection,LOCAL_ADMIN_TEST_TOKEN:token,CORS_ORIGINS:front},windowsHide:true,stdio:"ignore"});
  viteProcess=spawn(process.execPath,["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port",String(frontPort),"--strictPort"],{cwd:root,env:{...process.env,NODE_ENV:"development",VITE_API_BASE_URL:api,VITE_LOCAL_CHECKOUT_URL:api},windowsHide:true,stdio:"ignore"});
  await ready(api+"/health"); await ready(front);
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
    assert.equal((await fetch(api+"/api/v1/admin/orders")).status,401);
    assert.equal((await fetch(api+"/api/v1/admin/orders",{headers})).status,200);
    console.log("Démonstration prête : données fictives, aucun paiement, uniquement sur ce PC.");
    console.log("Boutique : "+front+"/boutique");
    console.log("Panier   : "+front+"/panier");
    console.log("Admin    : "+front+"/admin");
    if(demoMode){
      if(!process.stdin.isTTY) throw Error("Lancez la démo depuis votre propre terminal interactif.");
      console.log("Code administrateur temporaire (valable jusqu'à fermeture) : "+token);
      console.log("Gardez ce code privé. Appuyez sur Entrée pour arrêter et supprimer la base fictive.");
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
  await page.locator("input[name=token]").fill(token);
  await page.getByRole("button",{name:"Consulter les commandes"}).click();
  await page.getByRole("heading",{name:/Client fictif/}).waitFor();
  await page.getByRole("heading",{name:/Livraison fictive/}).waitFor();
  const catalogArea=page.locator("section").filter({has:page.getByRole("heading",{name:"Catalogue · gestion locale"})});
  await catalogArea.locator("input[type=password]").fill(token);
  await page.getByRole("button",{name:"Charger le catalogue"}).click();
  await page.getByRole("heading",{name:"Coordonnées et réseaux"}).waitFor();
  await page.getByLabel("E-mail",{exact:true}).fill("test@example.invalid");
  await page.getByLabel("Adresse",{exact:true}).fill("Adresse test navigateur");
  await page.getByRole("button",{name:"Enregistrer les réglages"}).click();
  await page.getByText("Réglages enregistrés en local.").waitFor();
  await page.goto(front+"/contact");
  await page.getByText("Adresse test navigateur",{exact:true}).first().waitFor();
  assert.ok(await page.getByText("Adresse test navigateur",{exact:true}).count() >= 2);
  console.log("OK admin commandes, réglages affichés Contact et footer.");
  await page.goto(front+"/admin");
  await page.locator("section").filter({has:page.getByRole("heading",{name:"Catalogue · gestion locale"})}).locator("input[type=password]").fill(token);
  await page.getByRole("button",{name:"Charger le catalogue"}).click();
  await page.getByRole("button",{name:"Produits",exact:true}).click();
  await page.getByLabel("Sélection",{exact:true}).selectOption("hijab-test");
  await page.locator("input[name=priceFcfa]").fill("3200");
  await page.getByRole("button",{name:"Enregistrer",exact:true}).click();
  await page.getByText("Modification enregistrée dans la base locale.").waitFor();
  await page.goto(front+"/boutique");
  await page.getByRole("heading",{name:"Hijab de test",exact:true}).waitFor();
  assert.match(await page.getByText(/3\s*200 FCFA/).first().innerText(), /3\s*200 FCFA/);
  const img=page.getByRole("img",{name:"Hijab de test",exact:true});
  try { await img.scrollIntoViewIfNeeded(); await page.waitForFunction(()=>Array.from(document.images).some(i=>i.alt==="Hijab de test"&&i.complete&&i.naturalWidth>0),{},{timeout:10000});console.log("OK photo Cloudinary: chargement réel vérifié."); } catch { console.log("Photo Cloudinary: URL correcte, chargement réel non confirmé."); }
  await page.goto(front+"/admin");
  await page.locator("section").filter({has:page.getByRole("heading",{name:"Catalogue · gestion locale"})}).locator("input[type=password]").fill(token);
  await page.getByRole("button",{name:"Charger le catalogue"}).click();
  await page.getByRole("button",{name:"Produits",exact:true}).click();
  await page.getByLabel("Sélection",{exact:true}).selectOption("hijab-test");
  page.once("dialog", dialog=>dialog.accept());
  await page.getByRole("button",{name:"Retirer",exact:true}).click();
  await page.getByText("Modification enregistrée dans la base locale.").waitFor();
  await page.goto(front+"/boutique");
  await page.getByText("Aucun article trouvé.").waitFor();
  assert.equal(await page.getByRole("heading",{name:"Hijab de test",exact:true}).count(),0);
  const removed=await (await fetch(api+"/api/v1/catalog")).json();
  assert.equal(removed.products.length,0);
  console.log("OK admin catalogue navigateur: prix modifié, retrait et boutique vide sans fallback.");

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
