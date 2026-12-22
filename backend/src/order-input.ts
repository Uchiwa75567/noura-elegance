type Fulfillment = "pickup" | "delivery";
type Payment = "cash" | "mobile_money";

export type OrderInput = {
  requestId: string;
  name: string;
  phone: string;
  fulfillment: Fulfillment;
  address: string | null;
  payment: Payment;
  items: { id: string; quantity: number }[];
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const productId = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const bounded = (value: unknown, min: number, max: number) =>
  typeof value === "string" && value.trim().length >= min && value.trim().length <= max
    ? value.trim() : null;

export function parseOrderInput(value: unknown): OrderInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const { requestId, fulfillment, payment, items } = v;
  const name = bounded(v.name, 2, 120);
  const phone = bounded(v.phone, 7, 25);
  if (!name || !phone || !/^\+?[0-9 ()-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  if (typeof requestId !== "string" || !uuid.test(requestId)) return null;
  if (fulfillment !== "pickup" && fulfillment !== "delivery") return null;
  if (payment !== "cash" && payment !== "mobile_money") return null;
  const address = fulfillment === "delivery" ? bounded(v.address, 5, 300) : null;
  if (fulfillment === "delivery" && !address) return null;
  if (!Array.isArray(items) || !items.length || items.length > 30) return null;
  const seen = new Set<string>();
  const lines: OrderInput["items"] = [];
  for (const value of items) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const { id, quantity } = value as Record<string, unknown>;
    if (typeof id !== "string" || id.length > 64 || !productId.test(id) || seen.has(id)) return null;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return null;
    seen.add(id);
    lines.push({ id, quantity });
  }
  return { requestId, name, phone, fulfillment, payment, address, items: lines };
}
