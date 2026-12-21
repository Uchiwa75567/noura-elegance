export function databaseUrl(key: "DATABASE_URL" | "MIGRATION_DATABASE_URL"): string {
  const value = process.env[key];
  const url = URL.parse(value ?? "");
  if (!value || !url || !["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname) {
    throw new Error(`Configure a PostgreSQL URL in ${key}.`);
  }
  return value;
}

export function serverConfig() {
  const port = Number(process.env.PORT ?? "3001");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }

  const origins = (process.env.CORS_ORIGINS ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  for (const origin of origins) {
    const url = URL.parse(origin);
    if (!url || !["http:", "https:"].includes(url.protocol) || url.origin !== origin) {
      throw new Error("CORS_ORIGINS must contain exact HTTP(S) origins without trailing slashes.");
    }
  }

  return { port, origins: new Set(origins), connectionString: databaseUrl("DATABASE_URL") };
}
