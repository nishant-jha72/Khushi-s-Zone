const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config();

/**
 * Resolves SSL options for Supabase PostgreSQL connections.
 * - Set DB_SSL=false for local PostgreSQL servers without TLS.
 * - Set DB_SSL_CA (PEM string, \n-escaped) for strict certificate verification.
 * - Set DB_SSL_REJECT_UNAUTHORIZED=true to enforce CA verification with system roots.
 */
function resolveSslConfig() {
  const sslEnv = String(process.env.DB_SSL || "").trim().toLowerCase();
  if (sslEnv === "false" || sslEnv === "0" || sslEnv === "disable") {
    return false;
  }

  if (process.env.DB_SSL_CA) {
    return {
      rejectUnauthorized: true,
      ca: process.env.DB_SSL_CA.replace(/\\n/g, "\n"),
    };
  }

  const sslRejectEnv = String(process.env.DB_SSL_REJECT_UNAUTHORIZED || "")
    .trim()
    .toLowerCase();
  const rejectUnauthorized = sslRejectEnv
    ? sslRejectEnv === "true"
    : process.env.NODE_ENV === "production";

  return { rejectUnauthorized };
}

/**
 * Strips `sslmode` query param so `pg-connection-string` does not override
 * the explicit `ssl` configuration passed to `pg.Pool`.
 */
function normalizeConnectionString(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Builds `pg.Pool` configuration from Supabase connection string
 * (`DATABASE_URL`, or `SUPABASE_DB_URL` alias).
 */
function buildPoolConfig() {
  const connectionString =
    process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "";

  if (!connectionString.trim()) {
    console.warn(
      "⚠️ DATABASE_URL (or SUPABASE_DB_URL) is not set. PostgreSQL queries will fail until configured."
    );
  }

  return {
    connectionString: normalizeConnectionString(connectionString),
    ssl: resolveSslConfig(),
    max: parseInt(process.env.DB_POOL_MAX, 10) || 20,
    idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT_MS, 10) || 30000,
    connectionTimeoutMillis:
      parseInt(process.env.DB_CONNECTION_TIMEOUT_MS, 10) || 10000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  };
}

/**
 * Returns non-sensitive connection metadata for logging (never includes password or raw URL).
 */
function getConnectionMetadata() {
  const rawUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL || "";
  const source = process.env.DATABASE_URL
    ? "DATABASE_URL"
    : process.env.SUPABASE_DB_URL
      ? "SUPABASE_DB_URL"
      : "UNSET";

  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl.trim());
      return {
        source,
        host: parsed.hostname || "unknown",
        port: parsed.port || "5432",
        database: parsed.pathname.replace(/^\//, "") || "postgres",
        user: decodeURIComponent(parsed.username || "unknown"),
      };
    } catch {
      return {
        source,
        host: "unknown",
        port: "5432",
        database: "unknown",
        user: "unknown",
      };
    }
  }

  return {
    source,
    host: "unset",
    port: "5432",
    database: "unset",
    user: "unset",
  };
}

const pool = new Pool(buildPoolConfig());

// Prevent unhandled 'error' events from idle pool clients (e.g. Supabase pooler restarts)
pool.on("error", (err) => {
  console.error("❌ Unexpected PostgreSQL idle client error:", err.message);
});

async function initializeDatabase() {
  const meta = getConnectionMetadata();
  let client;
  try {
    client = await pool.connect();
    const res = await client.query(
      "SELECT current_database() AS database, current_user AS user"
    );
    const info = res.rows[0] || {};
    console.log(
      `📡 Connected to PostgreSQL (${meta.source}) db="${info.database || meta.database}" user="${info.user || meta.user}" host="${meta.host}:${meta.port}"`
    );
    return { ok: true, database: info.database, user: info.user, host: meta.host };
  } catch (error) {
    console.error(
      `❌ Database initialization error (${meta.source} -> ${meta.host}:${meta.port}):`,
      error.message
    );
    return { ok: false, error: error.message };
  } finally {
    if (client) client.release();
  }
}

async function closeDatabase() {
  try {
    await pool.end();
    console.log("🔌 PostgreSQL connection pool closed.");
  } catch (error) {
    console.error("❌ Error closing PostgreSQL pool:", error.message);
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  initializeDatabase,
  closeDatabase,
  getConnectionMetadata,
};
