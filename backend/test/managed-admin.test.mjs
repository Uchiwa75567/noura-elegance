import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPair,SignJWT} from "jose";
import {createApp} from "../dist/app.js";
import {managedAdminGuard} from "../dist/managed-admin.js";
const issuer="https://fixture.example.invalid";
test("managed authorization rejects forged, unverified, expired, banned and non-admin users",async()=>{
 const {privateKey,publicKey}=await generateKeyPair("EdDSA");
 const other=await generateKeyPair("EdDSA");
 const db={query:async(sql,args)=>({rows:sql.includes("administration.admins")?(args[0]==="approved"?[{allowed:1}]:[]):[]})};
 const guard=managedAdminGuard(db,issuer,async()=>publicKey);
 const app=createApp(db,new Set(["https://fixture-ui.example.invalid"]),undefined,undefined,undefined,{admin:db,orders:db,authorize:guard});
 const server=app.listen(0,"127.0.0.1");
 await new Promise((resolve,reject)=>{server.once("listening",resolve);server.once("error",reject);});
 const base="http://127.0.0.1:"+server.address().port;
 const sign=(claims={},key=privateKey,iss=issuer,aud=issuer,expires="15m")=>new SignJWT({emailVerified:true,banned:false,...claims}).setProtectedHeader({alg:"EdDSA"}).setSubject(claims.sub??"approved").setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(expires).sign(key);
 const get=async(token,path="/api/v1/admin/orders")=>(await fetch(base+path,{headers:token?{Authorization:"Bearer "+token}:{}})).status;
 try{
  assert.equal(await get(),401);
  assert.equal(await get(await sign({emailVerified:false})),401);
  assert.equal(await get(await sign({banned:true})),401);
  assert.equal(await get(await sign({},other.privateKey)),401);
  assert.equal(await get(await sign({},privateKey,"https://other.invalid")),401);
  assert.equal(await get(await sign({},privateKey,issuer,"https://other.invalid")),401);
  assert.equal(await get(await sign({},privateKey,issuer,issuer,1)),401);
  assert.equal(await get(await sign({sub:"not-approved"})),403);
  assert.equal(await get(await sign()),200);
  assert.equal(await get(await sign(),"/api/v1/admin/login"),404);
  assert.equal(await get(undefined,"/api/v1/admin/catalog"),401);
  assert.equal(await get(undefined,"/api/v1/admin/orders/abc"),401);
  const photo=await fetch(base+"/api/v1/admin/catalog/photos",{method:"POST",headers:{"content-type":"image/png"},body:new Uint8Array(20)});
  assert.equal(photo.status,401);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
