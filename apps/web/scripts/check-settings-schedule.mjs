import assert from 'node:assert/strict';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';

async function run() {
  const loginRes = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'operator@gomail.local', password: 'Operator123!' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

  const profRes = await fetch(`${BASE_URL}/api/profile`, { headers: { Cookie: cookie } });
  assert.equal(profRes.status, 200);
  const profData = await profRes.json();
  assert.equal(profData.profile.email, 'operator@gomail.local');
  assert.ok(['smtp', 'simulasi'].includes(profData.smtp.mode));

  const putProf = await fetch(`${BASE_URL}/api/profile`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ nama: profData.profile.nama }),
  });
  assert.equal(putProf.status, 200);

  const [tplRes, recRes] = await Promise.all([
    fetch(`${BASE_URL}/api/templates`, { headers: { Cookie: cookie } }),
    fetch(`${BASE_URL}/api/penerima`, { headers: { Cookie: cookie } }),
  ]);
  const tplData = await tplRes.json();
  const recData = await recRes.json();

  if (tplData.templates?.[0] && recData.recipients?.[0]) {
    const pastIso = new Date(Date.now() - 60_000).toISOString();
    const createSched = await fetch(`${BASE_URL}/api/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        judul: 'Uji Jadwal Jatuh Tempo',
        template_id: tplData.templates[0].template_id,
        penerima_list: [recData.recipients[0].penerima_id],
        send_now: false,
        scheduled_at: pastIso,
      }),
    });
    assert.equal(createSched.status, 201);
    const created = await createSched.json();
    assert.equal(created.broadcast.status, 'scheduled');

    const runSched = await fetch(`${BASE_URL}/api/broadcast/scheduled`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(runSched.status, 200);
    const runData = await runSched.json();
    assert.ok(runData.count >= 1, 'Broadcast terjadwal harus ikut diproses');
  }

  console.log('Check Settings Profil/SMTP & Scheduled Broadcast lulus.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
