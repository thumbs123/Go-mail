import assert from 'node:assert/strict';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';

async function run() {
  const unauth = await fetch(`${BASE_URL}/api/analytics`);
  assert.equal(unauth.status, 401, 'Tanpa sesi harus 401');

  const loginRes = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@gomail.local', password: 'Admin123!' }),
  });
  assert.equal(loginRes.status, 200, 'Login admin harus 200');
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

  const res = await fetch(`${BASE_URL}/api/analytics`, { headers: { Cookie: cookie } });
  assert.equal(res.status, 200, 'GET /api/analytics harus 200');
  const data = await res.json();

  assert.equal(typeof data.summary?.email_sent, 'number');
  assert.equal(typeof data.summary?.open_rate, 'number');
  assert.ok(Array.isArray(data.dailyStats));
  assert.ok(Array.isArray(data.recentBroadcasts));
  assert.ok(Array.isArray(data.recentLogs));

  const filteredRes = await fetch(`${BASE_URL}/api/analytics?event_type=sent`, {
    headers: { Cookie: cookie },
  });
  assert.equal(filteredRes.status, 200);
  const filtered = await filteredRes.json();
  assert.ok(
    filtered.recentLogs.every((l) => l.event_type === 'sent'),
    'Filter event_type=sent harus konsisten'
  );

  console.log('Check /api/analytics lulus.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
