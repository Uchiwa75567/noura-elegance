import express from "express";
import type { Pool } from "pg";

const productId = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function createApp(database: Pick<Pool, "query">, origins: ReadonlySet<string>) {
  const app = express();
  app.disable("x-powered-by");
  app.set("query parser", "simple");

  app.use((req, res, next) => {
    res.vary("Origin");
    const origin = req.get("Origin");
    if (origin && !origins.has(origin)) {
      return res.status(403).json({ error: "origin_not_allowed" });
    }
    if (origin) res.set("Access-Control-Allow-Origin", origin);
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/v1", (req, res, next) => {
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      return res.sendStatus(204);
    }
    if (Object.keys(req.query).length > 0) {
      return res.status(400).json({ error: "invalid_query" });
    }
    next();
  });

  app.get("/api/v1/catalog", async (_req, res) => {
    const { rows } = await database.query(`
      SELECT
        COALESCE((SELECT jsonb_agg(to_jsonb(p) - 'position' ORDER BY position, id)
                  FROM catalog.public_products p), '[]') AS products,
        COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'position' ORDER BY position, id)
                  FROM catalog.public_categories c), '[]') AS categories,
        COALESCE((SELECT jsonb_agg(to_jsonb(c) - 'position' ORDER BY position, id)
                  FROM catalog.public_collections c), '[]') AS collections
    `);
    res.json(rows[0]);
  });

  app.get("/api/v1/products/:id", async (req, res) => {
    const { id } = req.params;
    if (id.length > 64 || !productId.test(id)) {
      return res.status(400).json({ error: "invalid_product_id" });
    }
    const { rows } = await database.query(
      "SELECT to_jsonb(p) - 'position' AS product FROM catalog.public_products p WHERE id = $1",
      [id],
    );
    if (!rows[0]) return res.status(404).json({ error: "product_not_found" });
    res.json(rows[0].product);
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  const handleError: express.ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof URIError) {
      res.status(400).json({ error: "malformed_path" });
      return;
    }
    console.error("Catalog request failed.");
    res.status(503).json({ error: "catalog_unavailable" });
  };
  app.use(handleError);
  return app;
}
