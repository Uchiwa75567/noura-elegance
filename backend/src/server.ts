import pg from "pg";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";
import { validLocalAdminToken } from "./local-admin.ts";
import { validDemoHash } from "./local-login.ts";
import { configureManagedAdmin } from "./managed-admin.ts";

function start() {
  let config: ReturnType<typeof serverConfig>;
  try {
    config = serverConfig();
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
    return;
  }

  const pool = new pg.Pool({
    connectionString: config.connectionString,
    max: 5,
    connectionTimeoutMillis: 8_000,
    query_timeout: 10_000,
  });
  pool.on("error", () => console.error("Idle PostgreSQL connection interrupted."));
  // Disabled by default; this integration is deliberately restricted to local testing.
  const localCheckout = process.env.LOCAL_CHECKOUT_DATABASE_URL;
  const checkout = localCheckout ? URL.parse(localCheckout) : null;
  if (localCheckout && (!checkout || !["postgres:", "postgresql:"].includes(checkout.protocol)
      || !["127.0.0.1", "localhost", "[::1]"].includes(checkout.hostname)
      || process.env.NODE_ENV === "production")) {
    console.error("LOCAL_CHECKOUT_DATABASE_URL is for local testing only.");
    process.exitCode = 1;
    return;
  }
  const checkoutDatabase = checkout ? new pg.Pool({
    connectionString: checkout.href, max: 3, connectionTimeoutMillis: 5000, query_timeout: 10000,
  }) : undefined;
  checkoutDatabase?.on("error", () => console.error("Idle checkout database connection interrupted."));
  const adminToken = process.env.LOCAL_ADMIN_TEST_TOKEN;
  if (adminToken && (!checkoutDatabase || !validLocalAdminToken(adminToken))) {
    console.error("LOCAL_ADMIN_TEST_TOKEN is available only with a local checkout database and a 43-character base64url token.");
    process.exitCode = 1;
    return;
  }
  const adminHash=process.env.LOCAL_ADMIN_TEST_PASSWORD_HASH;
  if(adminHash && (!checkoutDatabase || !adminToken || !validDemoHash(adminHash))){console.error("Invalid local demo identity configuration.");process.exitCode=1;return;}
  let managed: Parameters<typeof createApp>[5];
  if (process.env.NOURA_PREPRODUCTION_ENABLED==="1") {
    if (checkoutDatabase || adminToken || adminHash) throw Error("Demo and managed auth cannot run together.");
    const adminUrl=process.env.ADMIN_DATABASE_URL, orderUrl=process.env.ORDER_DATABASE_URL, authUrl=process.env.NEON_AUTH_BASE_URL;
    if(!adminUrl || !orderUrl || !authUrl || !config.origins.size || adminUrl===orderUrl || adminUrl===config.connectionString || orderUrl===config.connectionString) throw Error("Dedicated preproduction role connections and origins are required.");
    const authHost=new URL(authUrl).hostname.split('.')[0];
    const targets=[config.connectionString,adminUrl,orderUrl].map(value=>new URL(value));
    if(new Set(targets.map(u=>u.username)).size!==3||targets.some(u=>u.pathname!==targets[0].pathname||u.hostname.split('.')[0].replace(/-pooler$/,'')!==authHost)) throw Error("The three database roles must be distinct and target the selected Auth branch.");
    if(process.env.LOCAL_PHOTO_FIXTURE==="1")throw Error("Simulated photos are not allowed in preproduction.");
    const admin=new pg.Pool({connectionString:adminUrl,max:3,connectionTimeoutMillis:8000,query_timeout:10000});
    const orders=new pg.Pool({connectionString:orderUrl,max:3,connectionTimeoutMillis:8000,query_timeout:10000});
    for(const db of [admin,orders]) db.on("error",()=>console.error("Preproduction PostgreSQL connection interrupted."));
    managed={admin,orders,authorize:configureManagedAdmin(admin,authUrl)};
  }
  const host = checkoutDatabase ? "127.0.0.1" : "0.0.0.0";
  const server = createApp(pool, config.origins, checkoutDatabase, adminToken, adminHash, managed).listen(config.port, host, () => {
    console.info(`Catalog API listening on port ${config.port}.`);
  });
  server.on("error", async () => {
    console.error("Unable to start the HTTP listener.");
    await Promise.all([pool.end(), checkoutDatabase?.end(), (managed?.admin as pg.Pool|undefined)?.end(), (managed?.orders as pg.Pool|undefined)?.end()]);
    process.exitCode = 1;
  });

  const shutdown = () => server.close(() => void Promise.all([pool.end(), checkoutDatabase?.end(), (managed?.admin as pg.Pool|undefined)?.end(), (managed?.orders as pg.Pool|undefined)?.end()]));
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

start();
