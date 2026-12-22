import express, { type RequestHandler } from "express";
import type { Pool } from "pg";
import { parseOrderInput } from "./order-input.ts";
import { saveOrder } from "./order-service.ts";
import { localOrderListing, localOrderDetail, requireLocalAdmin } from "./local-admin.ts";
import { localCatalogAdministration } from "./catalog-admin.ts";
import { readShopSettings, writeShopSettings } from "./shop-settings.ts";
import { localAdminLogin } from "./local-login.ts";

const productId = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function createApp(database: Pick<Pool, "query">, origins: ReadonlySet<string>, checkoutDatabase?: Pick<Pool, "query">, localAdminToken?: string, localAdminHash?: string, managed?: { admin: Pick<Pool,'query'>; orders: Pick<Pool,'query'>; authorize: RequestHandler }) {
  const app = express();
  const orderDatabase=managed?.orders??checkoutDatabase;
  const adminDatabase=managed?.admin??checkoutDatabase;
  const authorize=managed?.authorize??(checkoutDatabase&&localAdminToken?requireLocalAdmin(localAdminToken):undefined);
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
    res.json({ status: "ok", ...(checkoutDatabase&&localAdminToken?{localDemoVersion:2}:{}) });
  });

  app.use("/api/v1", (req, res, next) => {
    if (req.method === "OPTIONS") {
      const checkoutPreflight = orderDatabase && req.path === "/orders";
      res.set("Access-Control-Allow-Methods", checkoutPreflight ? "POST, OPTIONS" : "GET, HEAD, OPTIONS");
      if (checkoutPreflight) res.set("Access-Control-Allow-Headers", "Content-Type");
      if (checkoutDatabase && localAdminToken && localAdminHash && req.path === "/admin/login") { res.set("Access-Control-Allow-Methods","POST, OPTIONS"); res.set("Access-Control-Allow-Headers","Content-Type"); }
      if (authorize && (req.path === "/admin/orders" || req.path.startsWith("/admin/orders/"))) res.set("Access-Control-Allow-Headers", "Authorization");
      if (authorize && (req.path === "/admin/catalog" || req.path.startsWith("/admin/catalog/") || req.path === "/admin/settings")) {
        res.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      }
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

  if (orderDatabase) {
    app.get("/api/v1/settings", readShopSettings(managed?database:orderDatabase));
    app.post("/api/v1/orders", express.json({ limit: "12kb" }), async (req, res) => {
      res.set("Cache-Control", "no-store");
      if (!req.is("application/json")) return res.status(415).json({ error: "json_required" });
      const order = parseOrderInput(req.body);
      if (!order) return res.status(400).json({ error: "invalid_order" });
      const receipt = await saveOrder(orderDatabase, order);
      if (!receipt) return res.status(409).json({ error: "order_not_accepted" });
      return res.status(201).json(receipt);
    });
  }

  if (checkoutDatabase && localAdminToken && localAdminHash) app.post("/api/v1/admin/login", express.json({limit:"2kb"}), localAdminLogin(localAdminToken,localAdminHash));
  if (adminDatabase && authorize) {
    app.get("/api/v1/admin/orders", authorize, localOrderListing(adminDatabase));
    app.get("/api/v1/admin/orders/:id", authorize, localOrderDetail(adminDatabase));
    app.put("/api/v1/admin/settings", authorize, express.json({ limit: "8kb" }), writeShopSettings(adminDatabase));
    app.use("/api/v1/admin/catalog", localCatalogAdministration(adminDatabase, authorize, !managed, Boolean(managed)));
  }

  app.use((_req, res) => {
    res.status(404).json({ error: "not_found" });
  });

  const handleError: express.ErrorRequestHandler = (err, _req, res, _next) => {
    const status = (err as { status?: number } | null)?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: status === 413 ? "payload_too_large" : "invalid_json" });
      return;
    }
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
