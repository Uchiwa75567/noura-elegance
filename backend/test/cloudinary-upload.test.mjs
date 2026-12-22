import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createApp} from "../dist/app.js";
const cloud="https://api.cloudinary.com/v1_1/dlhosbgdy/image/upload";
test("managed upload signs dynamic test folder and validates provider response",async()=>{
 const originalFetch=globalThis.fetch;
 process.env.NOURA_CLOUDINARY_API_KEY="fake-test-key";
 process.env.NOURA_CLOUDINARY_API_SECRET="fake-test-secret";
 let calls=0, mode="valid";const ids=[];
 const db={query:async()=>({rows:[]})};
 const app=createApp(db,new Set(),undefined,undefined,undefined,{admin:db,orders:db,authorize:(req,res,next)=>req.get("authorization")==="Bearer fixture"?next():res.sendStatus(401)});
 const server=app.listen(0,"127.0.0.1");
 await new Promise((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject);});
 const base="http://127.0.0.1:"+server.address().port+"/api/v1/admin/catalog/photos";
 globalThis.fetch=async(url,opts)=>{
  assert.equal(url,cloud);calls++;
  assert.equal(opts.redirect,"error");
  const form=opts.body;assert.equal(form.get("asset_folder"),"noura-aicha/tests");
  assert.equal(form.get("overwrite"),"false");assert.equal(form.get("use_asset_folder_as_public_id_prefix"),"false");
  assert.equal(form.get("api_key"),"fake-test-key");
  const id=form.get("public_id");assert.match(id,/^noura-aicha\/tests\/[0-9a-f-]{36}$/);ids.push(id);
  const params=[...form.entries()].filter(([k])=>!["file","api_key","signature"].includes(k)).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("&");
  assert.equal(form.get("signature"),createHash("sha1").update(params+"fake-test-secret").digest("hex"));
  const valid="https://res.cloudinary.com/dlhosbgdy/image/upload/v123/"+id+".png";
  return Response.json({public_id:mode==="wrong-id"?"noura-aicha/photos/unexpected":id,asset_folder:mode==="wrong-folder"?"noura-aicha/photos":"noura-aicha/tests",secure_url:mode==="wrong-url"?"https://res.cloudinary.com/dlhosbgdy/image/upload/v123/noura-aicha/tests/unexpected.png":valid,existing:mode==="existing"});
 };
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0,0,0]);
 const post=(auth=true,image=png)=>originalFetch(base,{method:"POST",headers:{"content-type":"image/png",...(auth?{authorization:"Bearer fixture"}:{})},body:image});
 try{
  assert.equal((await post(false)).status,401);
  assert.equal((await post(true,Buffer.alloc(20))).status,400);assert.equal(calls,0);
  const ok=await post();assert.equal(ok.status,200);const result=await ok.json();assert.equal(result.simulated,false);assert.ok(result.url.includes(ids[0]));
  for(mode of ["wrong-id","wrong-folder","wrong-url","existing"])assert.equal((await post()).status,502);
  assert.equal(new Set(ids).size,5);
 }finally{globalThis.fetch=originalFetch;delete process.env.NOURA_CLOUDINARY_API_KEY;delete process.env.NOURA_CLOUDINARY_API_SECRET;await new Promise(resolve=>server.close(resolve));}
});
