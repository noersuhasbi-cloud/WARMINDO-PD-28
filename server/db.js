import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

function buildPoolConfig() {
  // 1. Standard connection string (DATABASE_URL)
  if (process.env.DATABASE_URL) {
    return {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      max: Number(process.env.DB_MAX_CLIENTS || 10),
      connectionTimeoutMillis: 15000,
    };
  }

  // 2. Google Cloud SQL Unix Socket (/cloudsql/INSTANCE_CONNECTION_NAME)
  const instanceName = process.env.INSTANCE_CONNECTION_NAME;
  if (instanceName) {
    return {
      host: `/cloudsql/${instanceName}`,
      user: process.env.DB_USER || process.env.SQL_USER,
      password: process.env.DB_PASSWORD || process.env.SQL_PASSWORD,
      database: process.env.DB_NAME || process.env.SQL_DB_NAME,
      ssl: false,
      max: Number(process.env.DB_MAX_CLIENTS || 10),
      connectionTimeoutMillis: 15000,
    };
  }

  // 3. Standard TCP host/port
  return {
    host: process.env.DB_HOST || process.env.SQL_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || process.env.SQL_USER,
    password: process.env.DB_PASSWORD || process.env.SQL_PASSWORD,
    database: process.env.DB_NAME || process.env.SQL_DB_NAME,
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: Number(process.env.DB_MAX_CLIENTS || 10),
    connectionTimeoutMillis: 15000,
  };
}

export const pool = new Pool(buildPoolConfig());

pool.on('error', (err) => {
  console.error('[DB Pool Error]', err);
});

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
