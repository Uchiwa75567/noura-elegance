import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { databaseUrl } from "./config.ts";

const directory = new URL("../migrations/", import.meta.url);
let step = "verify migration files and configuration";

async function migrate() {
  const files = (await readdir(directory)).filter((file) => /^\d{3}_[a-z0-9_]+\.sql$/.test(file)).sort();
  const versions = new Set(files.map((file) => file.slice(0, 3)));
  if (files.length === 0 || versions.size !== files.length) {
    throw new Error("Missing migrations or duplicate versions.");
  }

  const client = new pg.Client({
    connectionString: databaseUrl("MIGRATION_DATABASE_URL"),
    connectionTimeoutMillis: 15_000,
  });

  try {
    step = "connect and acquire the migration lock";
    await client.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '15s'");
    await client.query("SELECT pg_advisory_xact_lock(19082026, 1)");
    step = "verify the applied migration history";
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.noura_schema_migrations (
        filename text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const { rows } = await client.query<{ filename: string; checksum: string }>(
      "SELECT filename, checksum FROM public.noura_schema_migrations ORDER BY filename",
    );
    const migrations = await Promise.all(files.map(async (filename) => {
      const sql = (await readFile(new URL(filename, directory), "utf8")).replaceAll("\r\n", "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      return { filename, sql, checksum };
    }));
    if (rows.some((row, index) => (
      row.filename !== migrations[index]?.filename || row.checksum !== migrations[index]?.checksum
    ))) {
      throw new Error("Applied migrations differ from local files.");
    }

    const pending = migrations.slice(rows.length);
    for (const { filename, sql, checksum } of pending) {
      step = `apply ${filename}`;
      await client.query(sql);
      await client.query(
        "INSERT INTO public.noura_schema_migrations (filename, checksum) VALUES ($1, $2)",
        [filename, checksum],
      );
    }
    step = "commit the migration transaction";
    await client.query("COMMIT");
    console.info(pending.length ? `Applied: ${pending.map(({ filename }) => filename).join(", ")}` : "Schema up to date.");
  } finally {
    // Disconnecting rolls back any transaction that has not been committed.
    await client.end();
  }
}

migrate().catch((error: { code?: unknown }) => {
  const code = typeof error.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
    ? ` (SQLSTATE ${error.code})`
    : "";
  console.error(`Migration failed while attempting to ${step}${code}.`);
  process.exitCode = 1;
});
