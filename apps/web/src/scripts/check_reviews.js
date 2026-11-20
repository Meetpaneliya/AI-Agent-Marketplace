const { Client } = require('pg');

async function main() {
  const c = new Client({ connectionString: 'postgresql://agentstore:agentstore@localhost:5432/agentstore' });
  await c.connect();

  const constraints = await c.query(`
    SELECT conname, contype, pg_get_constraintdef(oid) 
    FROM pg_constraint 
    WHERE conrelid = 'reviews'::regclass
  `);
  console.log('Reviews constraints:', constraints.rows);

  const cols = await c.query(`
    SELECT column_name, is_nullable, column_default 
    FROM information_schema.columns 
    WHERE table_name = 'reviews'
  `);
  console.log('Reviews columns details:', cols.rows);

  await c.end();
}

main().catch(console.error);
