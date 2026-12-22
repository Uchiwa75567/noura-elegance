import express, { type RequestHandler } from "express";
import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { requireLocalAdmin } from "./local-admin.ts";

const text = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
const id = (value: unknown) => typeof value === "string" && value.length <= 64 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) ? value : null;
const position = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100000 ? value : null;
const price = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 100000000 ? value : null;
const tags = (value: unknown) => Array.isArray(value) && value.length > 0 && value.length <= 20 && value.every((v) => text(v, 60) !== null) ? [...new Set(value.map((v) => String(v).trim()))] : null;
export const cloudinaryPhoto = (value: unknown) => typeof value === "string" && value.length <= 512 && /^https:\/\/res\.cloudinary\.com\/dlhosbgdy\/image\/upload\/(?:v\d+\/)?noura-aicha\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(?:jpg|jpeg|png|webp|avif)$/.test(value) ? value : null;

function bodyObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function localCatalogAdministration(database: Pick<Pool, "query">, authorization: string | RequestHandler, allowLocalFixture=false, managedPreproduction=false) {
  const router = express.Router();
  router.use(typeof authorization === "string" ? requireLocalAdmin(authorization) : authorization);
  router.post("/photos", express.raw({type:["image/jpeg","image/png","image/webp"],limit:"5mb"}), async(req,res)=>{
    const bytes=req.body;const mime=req.get("content-type");if(!Buffer.isBuffer(bytes)||bytes.length<12){res.status(400).json({error:"invalid_image"});return;}
    const valid=mime==="image/jpeg"?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==="image/png"?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):mime==="image/webp"?bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP":false;
    if(!valid){res.status(400).json({error:"invalid_image"});return;}
    if(allowLocalFixture&&process.env.NODE_ENV!=="production"&&process.env.LOCAL_PHOTO_FIXTURE==="1"){res.json({url:"https://res.cloudinary.com/dlhosbgdy/image/upload/v1797814419/noura-aicha/photos/abayarose.jpg",simulated:true});return;}
    const key=process.env.NOURA_CLOUDINARY_API_KEY, secret=process.env.NOURA_CLOUDINARY_API_SECRET; if(!key||!secret){res.status(503).json({error:"upload_unconfigured"});return;}
    const timestamp=Math.floor(Date.now()/1000).toString();
    const folder=managedPreproduction?"noura-aicha/tests":"noura-aicha/photos";
    const publicId=folder+"/"+randomUUID();
    // Dynamic Folders separates storage placement from the public delivery ID.
    const parameters:Record<string,string>={public_id:publicId,timestamp};
    if(managedPreproduction) Object.assign(parameters,{asset_folder:folder,overwrite:"false",use_asset_folder_as_public_id_prefix:"false"});
    const signed=Object.keys(parameters).sort().map(name=>name+"="+parameters[name]).join("&");
    const signature=createHash("sha1").update(signed+secret).digest("hex");
    const form=new FormData();
    form.set("file",new Blob([new Uint8Array(bytes)],{type:mime}),"photo");
    form.set("api_key",key);
    for(const [name,value] of Object.entries(parameters))form.set(name,value);
    form.set("signature",signature);
    try{
      const reply=await fetch("https://api.cloudinary.com/v1_1/dlhosbgdy/image/upload",{method:"POST",body:form,redirect:"error",signal:AbortSignal.timeout(30000)});
      if(!reply.ok)throw Error();
      const body=await reply.json() as {secure_url?:unknown; public_id?:unknown; asset_folder?:unknown; existing?:unknown};
      const url=cloudinaryPhoto(body.secure_url);
      if(!url)throw Error();
      if(managedPreproduction){
        const path=new URL(url).pathname.replace(/^\/dlhosbgdy\/image\/upload\/(?:v\d+\/)?/,"").replace(/\.(?:jpg|jpeg|png|webp|avif)$/,"");
        if(body.public_id!==publicId||body.asset_folder!==folder||body.existing===true||path!==publicId)throw Error();
      }
      res.json({url,simulated:false});
    }catch{res.status(502).json({error:"upload_failed"});}
  });
  router.use(express.json({ limit: "16kb" }));
  router.get("/", async (_req, res) => {
    const { rows } = await database.query(`
      SELECT
        COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY position,id) FROM (SELECT * FROM catalog.categories ORDER BY position,id LIMIT 100) c),'[]') AS categories,
        COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY position,id) FROM (SELECT * FROM catalog.collections ORDER BY position,id LIMIT 100) c),'[]') AS collections,
        COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY position,id) FROM (
          SELECT p.id,p.name,p.description,p.category_id AS "categoryId",p.collection_id AS "collectionId",
            p.price_fcfa AS "priceFcfa",p.sizes,p.colors,p.is_new AS "isNew",p.position,
            p.published_at IS NOT NULL AS published,
            (SELECT url FROM catalog.product_images WHERE product_id=p.id AND position=0) AS "imageUrl"
          FROM catalog.products p ORDER BY position,id LIMIT 100
        ) p),'[]') AS products
    `);
    res.json(rows[0]);
  });
  const jsonOnly: RequestHandler = (req, res, next) => {
    if (!req.is("application/json")) { res.status(415).json({ error: "json_required" }); return; }
    next();
  };
  for (const kind of ["categories", "collections"] as const) {
    router.put("/" + kind + "/:id", jsonOnly, async (req, res) => {
      const key = id(req.params.id), b = bodyObject(req.body), name = text(b.name, 120), pos = position(b.position);
      const description = kind === "collections" ? text(b.description, 1000) : null;
      if (!key || !name || pos === null || (kind === "collections" && !description)) { res.status(400).json({ error: "invalid_entry" }); return; }
      if (kind === "categories") {
        await database.query("INSERT INTO catalog.categories(id,name,position) VALUES ($1,$2,$3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,position=excluded.position", [key, name, pos]);
      } else {
        await database.query("INSERT INTO catalog.collections(id,name,description,position) VALUES ($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,position=excluded.position", [key, name, description, pos]);
      }
      res.json({ id: key });
    });
    router.delete("/" + kind + "/:id", async (req, res) => {
      const key = id(req.params.id);
      if (!key) { res.status(400).json({ error: "invalid_entry" }); return; }
      const result = await database.query(kind === "categories" ? "DELETE FROM catalog.categories WHERE id=$1 RETURNING id" : "DELETE FROM catalog.collections WHERE id=$1 RETURNING id", [key]);
      if (!result.rows.length) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ id: key });
    });
  }
  router.put("/products/:id", jsonOnly, async (req, res) => {
    const key = id(req.params.id), b = bodyObject(req.body);
    const name = text(b.name, 120), description = text(b.description, 2000), category = id(b.categoryId), collection = id(b.collectionId);
    const amount = b.priceFcfa === null ? null : price(b.priceFcfa);
    const sizes = tags(b.sizes), colors = tags(b.colors), pos = position(b.position), image = cloudinaryPhoto(b.imageUrl);
    if (!key || !name || !description || !category || !collection || !sizes || !colors || pos === null || (b.imageUrl!==null&&!image) || (b.published&&!image) ||
        typeof b.published !== "boolean" || typeof b.isNew !== "boolean" || (b.priceFcfa !== null && amount === null) || (b.published && amount === null)) {
      res.status(400).json({ error: "invalid_product" }); return;
    }
    // One statement atomically updates the product and its primary photo.
    await database.query(`
      WITH changed AS (
        INSERT INTO catalog.products(id,name,description,category_id,collection_id,price_fcfa,sizes,colors,is_new,position,published_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $11::boolean THEN now() ELSE NULL END)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,category_id=excluded.category_id,
          collection_id=excluded.collection_id,price_fcfa=excluded.price_fcfa,sizes=excluded.sizes,colors=excluded.colors,
          is_new=excluded.is_new,position=excluded.position,published_at=excluded.published_at
        RETURNING id
      ), removed AS (DELETE FROM catalog.product_images WHERE product_id IN (SELECT id FROM changed) AND position=0 AND $12::text IS NULL)
      INSERT INTO catalog.product_images(product_id,position,url,alt_text)
      SELECT id,0,$12,$2 FROM changed WHERE $12::text IS NOT NULL
      ON CONFLICT(product_id,position) DO UPDATE SET asset_key=NULL,url=excluded.url,alt_text=excluded.alt_text
    `, [key,name,description,category,collection,amount,sizes,colors,b.isNew,pos,b.published,image]);
    res.json({ id: key });
  });
  router.delete("/products/:id", async (req, res) => {
    const key = id(req.params.id);
    if (!key) { res.status(400).json({ error: "invalid_entry" }); return; }
    const result = await database.query("UPDATE catalog.products SET published_at=NULL WHERE id=$1 RETURNING id", [key]);
    if (!result.rows.length) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ id: key });
  });
  router.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const code = (err as { code?: unknown })?.code;
    if (code === "23503" || code === "23505" || code === "23514") {
      res.status(409).json({ error: "catalog_conflict" }); return;
    }
    next(err);
  });
  return router;
}
