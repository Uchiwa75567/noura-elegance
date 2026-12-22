import { strict as assert } from "node:assert";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../dist/app.js";

const origin = "http://127.0.0.1:5173";
const order = {
  requestId: "550e8400-e29b-41d4-a716-446655440000",
  name: "Client Test", phone: "+221770000000", fulfillment: "pickup",
  payment: "cash", items: [{ id: "hijab-test", quantity: 2 }], totalFcfa: 1,
};

async function withServer(db, run, adminToken) {
  const readOnly = { query: async () => { throw new Error("Unexpected catalog read"); } };
  const server = createApp(readOnly, new Set([origin]), db, adminToken).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    await run("http://127.0.0.1:" + server.address().port + "/api/v1/orders");
  } finally { await new Promise((resolve) => server.close(resolve)); }
}
const options = (body, from = origin) => ({
  method: "POST", headers: { "Content-Type": "application/json", Origin: from }, body: JSON.stringify(body),
});

test("the default catalog server has no order endpoint", async () => {
  await withServer(undefined, async (url) => assert.equal((await fetch(url, options(order))).status, 404));
});

test("local checkout validates forms and returns the server amount without marking payment paid", async () => {
  let inserts = 0;
  const db = { query: async (_sql, params) => {
    assert.ok(!params.includes(order.totalFcfa));
    inserts++;
    return { rows: inserts === 1 ? [{ id: "receipt", subtotal_fcfa: 4000, total_fcfa: 4000 }] : [] };
  } };
  await withServer(db, async (url) => {
    const preflight = await fetch(url, { method: "OPTIONS", headers: { Origin: origin } });
    assert.equal(preflight.headers.get("access-control-allow-headers"), "Content-Type");
    assert.equal((await fetch(url, options(order, "https://other.example"))).status, 403);
    assert.equal((await fetch(url, options({ ...order, fulfillment: "delivery" }))).status, 400);
    const reply = await fetch(url, options(order));
    assert.equal(reply.status, 201);
    assert.equal(reply.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await reply.json(), { id: "receipt", subtotalFcfa: 4000, totalFcfa: 4000, status: "pending_confirmation" });
    assert.equal((await fetch(url, options(order))).status, 409);
    assert.equal(inserts, 2);
  });
});

const integrationUrl = process.env.NOURA_LOCAL_ORDER_TEST_URL;
test("catalogue PostgreSQL local → HTTP → commande persistée", { skip: !integrationUrl }, async () => {
  const url = new URL(integrationUrl);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname), "Use a disposable local PostgreSQL instance");
  const { readFile } = await import("node:fs/promises");
  const { Client } = await import("pg");
  const db = new Client({ connectionString: integrationUrl });
  await db.connect();
  try {
    await db.query("BEGIN");
    for (const migration of ["001_catalog.sql", "002_public_catalog.sql", "003_orders.sql", "004_shop_settings.sql"]) {
      await db.query(await readFile(new URL("../migrations/" + migration, import.meta.url), "utf8"));
    }
    await db.query(`
      INSERT INTO catalog.categories(id,name) VALUES ('hijabs','Hijabs');
      INSERT INTO catalog.collections(id,name,description) VALUES ('test','Test','Fictif');
      INSERT INTO catalog.products(id,name,description,category_id,collection_id,price_fcfa,sizes,colors,published_at)
      VALUES ('hijab-test','Hijab de test','Fictif','hijabs','test',2000,ARRAY['unique'],ARRAY['bleu'],now());
      INSERT INTO catalog.product_images(product_id,position,asset_key) VALUES ('hijab-test',0,'hijab.jpg');
    `);
    const adminToken = (await import("node:crypto")).randomBytes(32).toString("base64url");
    await withServer(db, async (endpoint) => {
      const pickup = await fetch(endpoint, options(order));
      assert.equal(pickup.status, 201);
      assert.equal((await pickup.json()).totalFcfa, 4000);
      assert.equal((await fetch(endpoint, options(order))).status, 409);
      const delivery = await fetch(endpoint, options({ ...order, requestId: "550e8400-e29b-41d4-a716-446655440001", fulfillment: "delivery", address: "Adresse fictive", payment: "mobile_money" }));
      assert.equal(delivery.status, 201);
      assert.equal((await delivery.json()).totalFcfa, null);
      const missing = await fetch(endpoint, options({ ...order, requestId: "550e8400-e29b-41d4-a716-446655440002", items: [{ id: "absent", quantity: 1 }] }));
      assert.equal(missing.status, 409);
      const admin = endpoint.replace(/\/orders$/, "/admin/orders");
      assert.equal((await fetch(admin)).status, 401);
      const adminResult = await fetch(admin, { headers: { Authorization: "Bearer " + adminToken } });
      assert.equal(adminResult.status, 200);
      const saved = (await adminResult.json()).orders;
      assert.equal(saved.length, 2);
      assert.ok(saved.every((item) => item.paymentStatus === "pending" && item.subtotalFcfa === 4000));
      const base = endpoint.replace(/\/orders$/, "");
      const adminCatalog = base + "/admin/catalog";
      const headers = { Authorization: "Bearer " + adminToken, "Content-Type": "application/json", Origin: origin };
      const put = (path, body) => fetch(adminCatalog + path, { method: "PUT", headers, body: JSON.stringify(body) });
      assert.equal((await fetch(adminCatalog)).status, 401);
      const preflight = await fetch(adminCatalog + "/products/local-product", { method: "OPTIONS", headers: { Origin: origin } });
      assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, PUT, DELETE, OPTIONS");
      assert.equal((await put("/categories/test-category", { name: "Categorie fictive", position: 2 })).status, 200);
      assert.equal((await put("/collections/test-collection", { name: "Collection fictive", description: "Test", position: 2 })).status, 200);
      const product = { name: "Produit fictif", description: "Test", categoryId: "test-category", collectionId: "test-collection", priceFcfa: 3200, sizes: ["unique"], colors: ["ocre"], position: 0, isNew: false, published: true, imageUrl: "https://res.cloudinary.com/dlhosbgdy/image/upload/v123/noura-aicha/photos/test.jpg" };
      assert.equal((await put("/products/local-product", { ...product, imageUrl: "https://example.com/photo.jpg" })).status, 400);
      assert.equal((await put("/products/local-product", { ...product, priceFcfa: null })).status, 400);
      assert.equal((await put("/products/local-product", product)).status, 200);
      const list = await (await fetch(adminCatalog, { headers })).json();
      assert.equal(list.products.find(p => p.id === "local-product").priceFcfa, 3200);
      assert.equal(list.products.find(p => p.id === "local-product").imageUrl, product.imageUrl);
      assert.equal((await db.query("SELECT price FROM catalog.public_products WHERE id=$1", ["local-product"])).rows[0].price, 3200);
      assert.equal((await put("/products/local-product", { ...product, priceFcfa: 3700 })).status, 200);
      assert.equal((await db.query("SELECT price FROM catalog.public_products WHERE id=$1", ["local-product"])).rows[0].price, 3700);
      assert.equal((await fetch(adminCatalog + "/products/local-product", { method: "DELETE", headers })).status, 200);
      assert.equal((await db.query("SELECT id FROM catalog.public_products WHERE id=$1", ["local-product"])).rows.length, 0);
      assert.equal((await db.query("SELECT id FROM catalog.products WHERE id=$1", ["local-product"])).rows.length, 1);
      const settings = { email: "test@example.invalid", phone: "", address: "Adresse fictive", hours: "", instagram: "https://www.instagram.com/test/", tiktok: "", facebook: "", pinterest: "" };
      assert.equal((await fetch(base + "/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) })).status, 401);
      assert.equal((await fetch(base + "/admin/settings", { method: "PUT", headers, body: JSON.stringify({ ...settings, instagram: "https://example.com/test" }) })).status, 400);
      assert.equal((await fetch(base + "/admin/settings", { method: "PUT", headers, body: JSON.stringify(settings) })).status, 200);
      assert.deepEqual((await (await fetch(base + "/settings")).json()).settings, settings);


    }, adminToken);
    const { rows } = await db.query("SELECT payment_status,status.order_status FROM checkout.orders status ORDER BY request_id");
    assert.deepEqual(rows, Array.from({ length: 2 }, () => ({ payment_status: "pending", order_status: "pending_confirmation" })));
  } finally {
    await db.query("ROLLBACK");
    await db.end();
  }
});

test("local administrator endpoint protects order details on the server", async () => {
  const { randomBytes } = await import("node:crypto");
  const token = randomBytes(32).toString("base64url");
  const db = { query: async () => ({ rows: [{ id: "fictitious-order" }] }) };
  const server = createApp(db, new Set([origin]), db, token).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/api/v1/admin/orders";
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { Authorization: "Bearer " + randomBytes(32).toString("base64url") } })).status, 401);
    const reply = await fetch(url, { headers: { Origin: origin, Authorization: "Bearer " + token } });
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("cache-control"), "no-store");
    assert.deepEqual(await reply.json(), { orders: [{ id: "fictitious-order" }] });
  } finally { await new Promise((resolve) => server.close(resolve)); }
});