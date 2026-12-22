import { scryptSync, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export const testAdminEmail = "admin@noura.example.invalid";
export const validDemoHash = (v: string) => /^[a-f0-9]{32}:[a-f0-9]{64}$/.test(v);

// The local demo has a single ephemeral account, not a production authentication provider.
export function localAdminLogin(token:string, credentialHash:string): RequestHandler {
  if (!validDemoHash(credentialHash)) throw Error("Invalid demo password hash");
  const [salt, hash] = credentialHash.split(":");
  const expected=Buffer.from(hash,"hex");
  let attempts=0, period=0;
  return (req,res)=>{
    res.set("Cache-Control","no-store");
    const now=Date.now();
    if(now-period>60_000){period=now;attempts=0;}
    if(attempts>=5){res.set("Retry-After","60");res.status(429).json({error:"too_many_attempts"});return;}
    const {email,password}=req.body??{};
    attempts++;
    if(typeof email!=="string"||email.length>254||typeof password!=="string"||password.length<8||password.length>200){res.status(401).json({error:"invalid_credentials"});return;}
    const actual=scryptSync(password,Buffer.from(salt,"hex"),32);
    if(email.trim().toLowerCase()!==testAdminEmail||!timingSafeEqual(actual,expected)){res.status(401).json({error:"invalid_credentials"});return;}
    attempts=0;
    res.json({token});
  };
}
