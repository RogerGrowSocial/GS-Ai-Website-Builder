// Read-only internal database inventory before any recovery or migration.
import pg from 'pg';
const url = process.env.KAP_RECOVERY_DATABASE_URL;
const tables = ['kap_users','kap_sessions','kap_customers','kap_products','kap_orders','kap_order_items','kap_tickets','kap_messages','kap_returns','kap_events','kap_templates','kap_webhook_receipts','kap_order_notifications','kap_sourcing'];
async function inspect() {
  if (!url) { console.error('KAP recovery preflight: candidate connection not configured'); return; }
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10000, statement_timeout: 15000, application_name: 'kap-recovery-preflight' });
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const { rows } = await client.query("SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'public'");
    const names = new Set(rows.map(row => row.tablename));
    const counts = {};
    for (const table of tables) {
      counts[table] = names.has(table) ? (await client.query('SELECT count(*)::text AS count FROM public.' + table)).rows[0].count : null;
    }
    const ownerCount = names.has('kap_users') ? (await client.query("SELECT count(*)::text AS count FROM public.kap_users WHERE role = 'owner' AND active = true")).rows[0].count : null;
    await client.query('ROLLBACK');
    console.log('KAP recovery inventory: ' + JSON.stringify({ tableCount: names.size, counts, activeOwners: ownerCount, writes: false }));
  } catch (error) {
    // Never print connection strings, error messages, or record contents.
    const code = String(error?.code || 'unknown');
    console.error('KAP recovery preflight failed: ' + (/^[A-Z0-9_]{1,32}$/.test(code) ? code : 'unknown'));
  } finally { await client.end().catch(() => {}); }
}
await inspect();
