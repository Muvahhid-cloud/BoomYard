// Creates or updates the tables. Vercel runs this before every build.
import { openServer, update } from '../lib/db.ts';

const url = process.env.DATABASE_URL;
if (!url) console.log('No DATABASE_URL, so there is no database to update.');
else {
  const db = await openServer(url);
  try {
    console.log(`The database is ready. New steps: ${await update(db, (sql) => db.query(sql))}`);
  } finally {
    await db.close();
  }
}
