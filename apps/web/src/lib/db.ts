import { Pool, PoolClient, QueryResult } from 'pg';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl:
    process.env.DATABASE_SSL === 'true'
      ? { rejectUnauthorized: false }
      : undefined,
});

export async function query(queryText: string, params?: unknown[]): Promise<QueryResult> {
  const start = Date.now();
  try {
    const res = await pool.query(queryText, params);
    const duration = Date.now() - start;
    if (process.env.NODE_ENV !== 'production') {
      console.log('Query:', { rows: res.rowCount, duration });
    }
    return res;
  } catch (error) {
    console.error('Error executing query:', error);
    throw error;
  }
}

export async function getClient(): Promise<PoolClient> {
  return pool.connect();
}

export async function withRls<T>(
  organisasiId: string | null,
  userId: string | undefined,
  fn: (client: PoolClient) => Promise<T>,
  options?: { isAdminPusat?: boolean }
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.organisasi_id', $1, true)", [
      organisasiId || '',
    ]);
    await client.query("SELECT set_config('app.current_user_id', $1, true)", [
      userId || '',
    ]);
    await client.query("SELECT set_config('app.is_admin_pusat', $1, true)", [
      options?.isAdminPusat ? 'true' : 'false',
    ]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
