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
