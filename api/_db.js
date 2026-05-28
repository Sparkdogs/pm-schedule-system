const { Pool } = require("pg");

let pool;

function getPool() {
  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    const error = new Error("Missing DATABASE_URL or POSTGRES_URL");
    error.statusCode = 503;
    throw error;
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      ssl: connectionString.includes("localhost") ? false : { rejectUnauthorized: false },
    });
  }

  return pool;
}

async function query(text, params) {
  await ensureSchema();
  return getPool().query(text, params);
}

let schemaReady;

async function ensureSchema() {
  if (schemaReady) return schemaReady;

  schemaReady = getPool().query(`
    create table if not exists schedule_state (
      id text primary key,
      data jsonb not null,
      updated_at timestamptz not null default now()
    );

    create table if not exists admin_user (
      id text primary key,
      name text not null unique,
      password_hash text not null,
      salt text not null,
      iterations integer not null,
      created_at timestamptz not null default now()
    );
  `);

  return schemaReady;
}

module.exports = {
  query,
};
