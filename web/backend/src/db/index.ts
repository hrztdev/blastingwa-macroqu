import postgres from 'postgres';

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgres://bulk_app:BulkWa2026Secure@127.0.0.1:5432/bulk_db';

export const sql = postgres(DATABASE_URL, {
  max: 20,
  idle_timeout: 20,
  connect_timeout: 10,
});
