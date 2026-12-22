import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import type { Pool } from "pg";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const validLocalAdminToken = (value: string) => tokenPattern.test(value);

export function requireLocalAdmin(token: string): RequestHandler {
  if (!validLocalAdminToken(token)) throw new Error("Invalid local administrator token format.");
  const expected = Buffer.from(token, "ascii");

  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const presented = req.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!presented || !timingSafeEqual(expected, Buffer.from(presented, "ascii"))) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  };
}

export function localOrderListing(database: Pick<Pool, "query">): RequestHandler {
  return async (_req, res) => {
    const { rows } = await database.query(`
      SELECT id, created_at AS "createdAt", customer_name AS "customerName",
             customer_phone AS "phone", fulfillment, delivery_address AS "deliveryAddress",
             payment_method AS "paymentMethod", payment_status AS "paymentStatus",
             order_status AS "orderStatus", subtotal_fcfa AS "subtotalFcfa",
             total_fcfa AS "totalFcfa", items
      FROM checkout.orders ORDER BY created_at DESC, id DESC LIMIT 30
    `);
    res.json({ orders: rows });
  };
}

export function localOrderDetail(database: Pick<Pool,"query">): RequestHandler {
 return async (req,res) => {
 const key=req.params.id; if(typeof key!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key)){res.status(404).json({error:"not_found"});return;}
 const {rows}=await database.query(`SELECT id, created_at AS "createdAt", customer_name AS "customerName",customer_phone AS "phone",fulfillment,delivery_address AS "deliveryAddress",payment_method AS "paymentMethod",payment_status AS "paymentStatus",order_status AS "orderStatus",subtotal_fcfa AS "subtotalFcfa",total_fcfa AS "totalFcfa",delivery_fee_fcfa AS "deliveryFeeFcfa",items FROM checkout.orders WHERE id=$1::uuid`,[key]);
 if(!rows.length){res.status(404).json({error:"not_found"});return;} res.json({order:rows[0]});
 };
}
