import { Pool } from 'pg';

let pool: Pool | null = null;

/**
 * One shared connection pool per server process.
 * Server-only: never import this from client code.
 */
export function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not set. Add it to .env or to the environment.');
    }
    pool = new Pool({ connectionString, max: 5 });
  }
  return pool;
}
