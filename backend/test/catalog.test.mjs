import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import pg from "pg";
import { createApp } from "../dist/app.js";

const origin = "http://localhost:8080";

async function startApi(t, database) {
  const server = createApp(database, new Set([origin])).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  return (path, options) => fetch(base + path, options);
}

test("health, CORS, validation and sanitized database errors", async (t) => {
  const get = await startApi(t, {
    query: async () => { throw new Error("Internal database details"); },
  });
  const health = await get("/health", { headers: { Origin: origin } });
  assert.equal(health.headers.get("Access-Control-Allow-Origin"), origin);
  assert.deepEqual(await health.json(), { status: "ok" });

  const blocked = await get("/health", { headers: { Origin: "https://other.example" } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get("Access-Control-Allow-Origin"), null);

  const options = await get("/api/v1/catalog", { method: "OPTIONS", headers: { Origin: origin } });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("Access-Control-Allow-Methods"), "GET, HEAD, OPTIONS");
  assert.equal((await get("/api/v1/catalog", { method: "POST" })).status, 404);

  for (const path of [
    "/api/v1/catalog?unexpected=1",
    "/api/v1/products/unsupported%20id",
    "/api/v1/products/%FF",
    `/api/v1/products/${"x".repeat(65)}`,
  ]) {
    assert.equal((await get(path)).status, 400);
  }

  const unavailable = await get("/api/v1/catalog");
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { error: "catalog_unavailable" });
});

test("queries PostgreSQL and exposes only published products with images",
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const db = new pg.Client({
      connectionString: process.env.TEST_DATABASE_URL,
      connectionTimeoutMillis: 10_000,
    });
    await db.connect();
    t.after(async () => {
      await db.query("ROLLBACK");
      await db.end();
    });
    await db.query("BEGIN");

    const get = await startApi(t, db);
    assert.deepEqual(await (await get("/api/v1/catalog")).json(), {
      products: [], categories: [], collections: [],
    });

    await db.query(`
      INSERT INTO catalog.categories (id, name) VALUES ('test-accessoires', 'Accessoires de test');
      INSERT INTO catalog.collections (id, name, description)
      VALUES ('test-collection', 'Collection de test', 'Données transactionnelles.');
      INSERT INTO catalog.products
        (id, name, description, category_id, collection_id, price_fcfa, sizes, colors, published_at)
      VALUES
        ('test-public', 'Article de test', 'Exemple.', 'test-accessoires', 'test-collection',
         12500, ARRAY['Unique'], ARRAY['Crème'], CURRENT_TIMESTAMP),
        ('test-draft', 'Brouillon', 'Exemple.', 'test-accessoires', 'test-collection',
         NULL, ARRAY['Unique'], ARRAY['Crème'], NULL),
        ('test-future', 'À venir', 'Exemple.', 'test-accessoires', 'test-collection',
         12500, ARRAY['Unique'], ARRAY['Crème'], CURRENT_TIMESTAMP + interval '1 day'),
        ('test-no-image', 'Sans image', 'Exemple.', 'test-accessoires', 'test-collection',
         12500, ARRAY['Unique'], ARRAY['Crème'], CURRENT_TIMESTAMP);
      INSERT INTO catalog.product_images (product_id, position, asset_key)
      VALUES ('test-public', 1, 'product-2.jpg'), ('test-public', 0, 'product-1.jpg'),
             ('test-future', 0, 'product-1.jpg');
      INSERT INTO catalog.product_images (product_id, position, url, alt_text)
      VALUES ('test-draft', 0, 'https://res.cloudinary.com/demo/image/authenticated/catalog-draft.gif',
              'Aperçu du brouillon');
    `);

    for (const sql of [
      "UPDATE catalog.products SET price_fcfa = -1 WHERE id = 'test-public'",
      "UPDATE catalog.products SET published_at = CURRENT_TIMESTAMP WHERE id = 'test-draft'",
      "UPDATE catalog.product_images SET url = 'https://example.com/test.jpg' WHERE product_id = 'test-public'",
    ]) {
      await db.query("SAVEPOINT constraint_check");
      await assert.rejects(db.query(sql), { code: "23514" });
      await db.query("ROLLBACK TO SAVEPOINT constraint_check");
    }

    const response = await get("/api/v1/catalog");
    assert.equal(response.status, 200);
    const snapshot = await response.json();
    assert.equal(snapshot.categories[0].id, "test-accessoires");
    assert.equal(snapshot.collections[0].id, "test-collection");
    assert.deepEqual(snapshot.products, [{
      id: "test-public",
      name: "Article de test",
      description: "Exemple.",
      price: 12500,
      sizes: ["Unique"],
      colors: ["Crème"],
      isNew: false,
      categoryId: "test-accessoires",
      category: "Accessoires de test",
      collection: "test-collection",
      image: { url: null, assetKey: "product-1.jpg", alt: null },
    }]);

    assert.deepEqual(await (await get("/api/v1/products/test-public")).json(), snapshot.products[0]);
    const { rows: draftImages } = await db.query(
      "SELECT url, alt_text FROM catalog.product_images WHERE product_id = $1 AND position = $2",
      ["test-draft", 0],
    );
    assert.deepEqual(draftImages, [{
      url: "https://res.cloudinary.com/demo/image/authenticated/catalog-draft.gif",
      alt_text: "Aperçu du brouillon",
    }]);
    for (const id of ["test-draft", "test-future", "test-no-image", "missing"]) {
      assert.equal((await get(`/api/v1/products/${id}`)).status, 404);
    }
  },
);
