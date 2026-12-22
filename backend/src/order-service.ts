import type { Pool } from "pg";
import type { OrderInput } from "./order-input.ts";

export async function saveOrder(database: Pick<Pool, "query">, order: OrderInput) {
  const result = await database.query<{
    id: string; subtotal_fcfa: number; total_fcfa: number | null;
  }>(
    `
    WITH requested AS (
       SELECT id, quantity FROM jsonb_to_recordset($7::jsonb) AS x(id text, quantity integer)
    ), quoted AS (
       SELECT p.id, p.name, p.price, p.image ->> 'url' AS photo, q.quantity
       FROM requested q JOIN catalog.public_products p USING (id)
    ), checked AS (
       SELECT COUNT(*) AS found, COALESCE(SUM(price::bigint * quantity), 0) AS subtotal,
              jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unitPriceFcfa', price, 'quantity', quantity, 'photo', photo) ORDER BY id) AS items
       FROM quoted
    )
    INSERT INTO checkout.orders (
        request_id, customer_name, customer_phone, fulfillment, delivery_address,
        payment_method, subtotal_fcfa, delivery_fee_fcfa, items
    )
    SELECT $1::uuid, $2, $3, $4, $5, $6, subtotal::int,
           CASE WHEN $4 = 'pickup' THEN 0 ELSE NULL END, items
    FROM checked WHERE found = (SELECT COUNT(*) FROM requested) AND subtotal BETWEEN 0 AND 2147483647
    ON CONFLICT (request_id) DO NOTHING
    RETURNING id, subtotal_fcfa, total_fcfa
    `,
    [order.requestId, order.name, order.phone, order.fulfillment, order.address, order.payment, JSON.stringify(order.items)],
  );
  const receipt = result.rows[0];
  return receipt ? {
    id: receipt.id,
    subtotalFcfa: receipt.subtotal_fcfa,
    totalFcfa: receipt.total_fcfa,
    status: "pending_confirmation" as const,
  } : null;
}
