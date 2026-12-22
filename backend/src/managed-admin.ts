import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { RequestHandler } from "express";
import type { Pool } from "pg";
export function managedAdminGuard(db: Pick<Pool,"query">, issuer:string, keys:JWTVerifyGetKey):RequestHandler {
 return async(req,res,next)=>{
  res.set("Cache-Control","no-store");
  const token=req.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_.-]{30,8192})$/)?.[1];
  if(!token){res.status(401).json({error:"unauthorized"});return;}
  let identity;
  try{
   const {payload}=await jwtVerify(token,keys,{issuer,audience:issuer,algorithms:["EdDSA"],requiredClaims:["sub","exp","iat"]});
   identity=payload;
   if(!identity.sub||identity.emailVerified!==true||identity.banned===true)throw Error();
  }catch{res.status(401).json({error:"unauthorized"});return;}
  try{
   const {rows}=await db.query("SELECT 1 FROM administration.admins WHERE auth_user_id=$1 AND enabled=true",[identity.sub]);
   if(!rows.length){res.status(403).json({error:"forbidden"});return;}
   next();
  }catch{res.status(503).json({error:"authorization_unavailable"});}
 };
}
export function configureManagedAdmin(db:Pick<Pool,"query">,base:string){
 const url=new URL(base);
 if(url.protocol!=="https:"||!url.hostname.endsWith(".neon.tech")||url.username||url.password||url.search||url.hash||!url.pathname.endsWith("/auth"))throw Error("Invalid NEON_AUTH_BASE_URL");
 return managedAdminGuard(db,url.origin,createRemoteJWKSet(new URL(url.href+"/.well-known/jwks.json")));
}
