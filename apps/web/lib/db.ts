// One small way to talk to PostgreSQL: a real server when DATABASE_URL is set, and a built-in one on your own computer.
import { STEPS } from './schema.ts';

type Row = Record<string, unknown>;
export type Query = <T = Row>(sql: string, values?: unknown[]) => Promise<T[]>;
export type Db = {
  query: Query;
  /** Everything inside is saved together, or nothing is */ together<T>(work: (query: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

export async function openServer(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 4, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 });
  pool.on('error', (error) => console.error('A database connection broke', error.message));
  return {
    query: async <T>(sql: string, values?: unknown[]) => (await pool.query(sql, values)).rows as T[],
    async together(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await work(async <T>(sql: string, values?: unknown[]) => {
          return (await client.query(sql, values)).rows as T[];
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => (broken = true));
        throw error;
      } finally {
        client.release(broken);
      }
    },
    close: () => pool.end(),
  };
}

/** PostgreSQL inside this program. Without a folder it forgets everything at the end. */
export async function openBuiltIn(folder?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = await PGlite.create(folder);
  const db: Db = {
    query: async <T>(sql: string, values?: unknown[]) => (await lite.query<T>(sql, values)).rows,
    together: (work) =>
      lite.transaction((tx) =>
        work(async <T>(sql: string, values?: unknown[]) => (await tx.query<T>(sql, values)).rows),
      ),
    close: () => lite.close(),
  };
  await update(db, (sql) => lite.exec(sql));
  return db;
}

/** Brings the tables up to date */
export async function update(db: Db, run: (sql: string) => Promise<unknown>): Promise<number> {
  await run('CREATE TABLE IF NOT EXISTS steps (number integer PRIMARY KEY)');
  const [{ done }] = await db.query<{ done: number }>('SELECT count(*)::int AS done FROM steps');
  for (let i = done; i < STEPS.length; i++)
    await run(`BEGIN; ${STEPS[i]}; INSERT INTO steps VALUES (${i + 1}); COMMIT;`);
  return STEPS.length - done;
}

// `next dev` loads this file again after every change, so the open database is kept outside of it
const shared = globalThis as { boomyardDb?: Promise<Db> };

/** The online website works without a database too. Then nobody can log in. */
export const hasDatabase = () => Boolean(process.env.DATABASE_URL) || process.env.NODE_ENV !== 'production';

export function database(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!hasDatabase()) throw new Error('DATABASE_URL is not set');
  shared.boomyardDb ??= !url || url === 'memory' ? openBuiltIn(url ? undefined : '.data') : openServer(url);
  // a failed start must not stay forever
  shared.boomyardDb.catch(() => (shared.boomyardDb = undefined));
  return shared.boomyardDb;
}
