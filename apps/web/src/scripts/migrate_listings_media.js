const { Client } = require('pg');

async function main() {
  const c = new Client({ connectionString: 'postgresql://agentstore:agentstore@localhost:5432/agentstore' });
  await c.connect();

  await c.query(`
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS image_url TEXT;
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS video_url TEXT;
  `);
  console.log('Successfully added image_url and video_url to listings table.');

  await c.end();
}

main().catch(console.error);
