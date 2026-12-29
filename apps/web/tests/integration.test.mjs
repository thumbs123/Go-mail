import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';

test('Healthcheck: GET /api/health terkoneksi ke database', async () => {
  const res = await fetch(`${BASE_URL}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.db, 'connected');
});

for (const script of [
  'check-auth.mjs',
  'check-broadcast.mjs',
  'check-analytics.mjs',
  'check-2fa.mjs',
  'check-settings-schedule.mjs',
]) {
  test(`Integration: ${script}`, () => {
    execFileSync(process.execPath, [resolve(process.cwd(), 'scripts', script)], {
      stdio: 'inherit',
      env: { ...process.env, APP_URL: BASE_URL },
    });
  });
}
