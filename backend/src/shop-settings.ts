import type { Pool } from "pg";
import type { RequestHandler } from "express";

const networks = { instagram: ["instagram.com","www.instagram.com"], tiktok: ["tiktok.com","www.tiktok.com"], facebook: ["facebook.com","www.facebook.com"], pinterest: ["pinterest.com","www.pinterest.com"] };
const days=["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"];
const contactKeys = ["email", "phone", "address", "hours"] as const;
export function parseShopSettings(value: unknown): Record<string,unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const result: Record<string,unknown> = {};
  for (const key of [...contactKeys, ...Object.keys(networks)]) {
    if (typeof input[key] !== "string") return null;
    const v = (input[key] as string).trim();
    if (v.length > (key==="hours"?700:300)) return null;
    result[key] = v;
    if (!v) continue;
    if (key === "email" && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)) return null;
    if (key === "phone" && !/^\+?[0-9 ()-]{7,30}$/.test(v)) return null;
    if (key in networks) {
      const url = URL.parse(v);
      if (!url || url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash || url.pathname === "/" ||
          !networks[key as keyof typeof networks].includes(url.hostname)) return null;
    }
  }
  if(input.weeklyHours!==undefined){
    if(!Array.isArray(input.weeklyHours)||input.weeklyHours.length!==7)return null;
    const hours:{open:string;close:string}[][]=[]; const time=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    for(const day of input.weeklyHours){if(!Array.isArray(day)||day.length>2)return null;const slots:{open:string;close:string}[]=[];for(const slot of day){if(!slot||typeof slot!=="object"||typeof slot.open!=="string"||typeof slot.close!=="string"||!time.test(slot.open)||!time.test(slot.close)||slot.open>=slot.close||slots.length&&slots[slots.length-1].close>slot.open)return null;slots.push({open:slot.open,close:slot.close});}hours.push(slots);}
    result.weeklyHours=hours;
    const grouped:string[]=[]; for(let i=0;i<7;){let j=i;while(j<6&&JSON.stringify(hours[j+1])===JSON.stringify(hours[i])) j++;grouped.push((i===j?days[i]:days[i]+" – "+days[j])+" : "+(hours[i].length?hours[i].map(x=>x.open+"–"+x.close).join(", "):"Fermé"));i=j+1;}
    result.hours=grouped.join("\n");
  }
  return result;
}
export function readShopSettings(database: Pick<Pool,"query">): RequestHandler {
  return async (_req,res) => {
    const { rows } = await database.query("SELECT settings FROM catalog.shop_settings WHERE singleton=true");
    res.json({ settings: rows[0]?.settings ?? null });
  };
}
export function writeShopSettings(database: Pick<Pool,"query">): RequestHandler {
  return async (req,res) => {
    if (!req.is("application/json")) { res.status(415).json({error:"json_required"}); return; }
    const settings = parseShopSettings(req.body);
    if (!settings) { res.status(400).json({error:"invalid_settings"}); return; }
    await database.query("INSERT INTO catalog.shop_settings(singleton,settings) VALUES(true,$1::jsonb) ON CONFLICT(singleton) DO UPDATE SET settings=excluded.settings,updated_at=now()", [JSON.stringify(settings)]);
    res.json({settings});
  };
}
