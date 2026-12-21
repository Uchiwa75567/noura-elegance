import pg from "pg";
import { createApp } from "./app.ts";
import { serverConfig } from "./config.ts";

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
  const server = createApp(pool, config.origins).listen(config.port, "0.0.0.0", () => {
    console.info(`Catalog API listening on port ${config.port}.`);
  });
  server.on("error", async () => {
    console.error("Unable to start the HTTP listener.");
    await pool.end();
    process.exitCode = 1;
  });

  const shutdown = () => server.close(() => void pool.end());
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

start();
