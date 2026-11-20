const { Client } = require('pg');

async function main() {
  const c = new Client({ connectionString: 'postgresql://agentstore:agentstore@localhost:5432/agentstore' });
  await c.connect();

  const mediaCols = await c.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'listing_media'");
  console.log('listing_media columns:', mediaCols.rows);

  await c.end();
}

main().catch(console.error);
