import assert from 'node:assert/strict';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';

async function login(email, password) {
  const res = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  return { status: res.status, cookie, data: await res.json() };
}

async function run() {
  const sa = await login('superadmin@gomail.local', 'SuperAdmin123!');
  assert.equal(sa.status, 200, 'Superadmin login harus 200');

  const orgRes = await fetch(`${BASE_URL}/api/organisasi`, {
    headers: { Cookie: sa.cookie },
  });
  assert.equal(orgRes.status, 200, 'Superadmin harus bisa akses /api/organisasi');

  const op = await login('operator@gomail.local', 'Operator123!');
  assert.equal(op.status, 200, 'Operator login harus 200');

  const opUsers = await fetch(`${BASE_URL}/api/users`, {
    headers: { Cookie: op.cookie },
  });
  assert.equal(opUsers.status, 403, 'Operator tidak boleh akses /api/users');

  console.log('Semua check RBAC & Auth lulus.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
