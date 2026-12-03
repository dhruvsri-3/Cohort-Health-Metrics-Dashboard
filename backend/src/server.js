import 'dotenv/config';
import { app } from './app.js';

const port = Number(process.env.PORT || 4000);
const server = app.listen(port, '0.0.0.0', () => console.log(`Cohort API listening on port ${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(async () => {
    const { pool } = await import('./db.js');
    await pool.end();
    process.exit(0);
  }));
}
