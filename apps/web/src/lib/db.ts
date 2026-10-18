import { Pool } from "pg";

const connectionString =
  process.env.DATABASE_URL ||
  "postgresql://agentstore:agentstore@localhost:5432/agentstore";

// Parse URL into explicit options so pg doesn't override rejectUnauthorized
const url = new URL(connectionString.replace(/^postgres(ql)?:\/\//, "http://"));

declare global {
  // eslint-disable-next-line no-var
  var __pg_pool: Pool | undefined;
}

const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";

const pool =
  globalThis.__pg_pool ||
  new Pool({
    host: url.hostname,
    port: parseInt(url.port || "5432", 10),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1) || "postgres",
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.__pg_pool = pool;
}

export default pool;
