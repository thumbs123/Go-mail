import assert from 'node:assert/strict';

const BASE_URL = process.env.APP_URL || 'http://localhost:3000';

async function run() {
  const loginRes = await fetch(`${BASE_URL}/api/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'operator@gomail.local', password: 'Operator123!' }),
  });
  assert.equal(loginRes.status, 200, 'Login operator harus 200');
  const cookie = (loginRes.headers.get('set-cookie') || '').split(';')[0];

  const tplRes = await fetch(`${BASE_URL}/api/templates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      judul: 'Test Broadcast Template',
      subjek: 'Halo {{nama}}',
      konten_text: 'Halo {{nama}}, nomor sertifikat Anda {{token}}.',
    }),
  });
  assert.equal(tplRes.status, 201);
  const { template } = await tplRes.json();

  const recRes = await fetch(`${BASE_URL}/api/penerima`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ nama: 'Uji Penerima', email: 'uji@example.com', kategori: 'Test' }),
  });
  assert.equal(recRes.status, 201);
  const { recipients } = await recRes.json();

  const bRes = await fetch(`${BASE_URL}/api/broadcast`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      judul: 'Uji Kirim Broadcast',
      template_id: template.template_id,
      penerima_list: [recipients[0].penerima_id],
      send_now: true,
      generate_certificates: true,
    }),
  });
  assert.equal(bRes.status, 201);
  const bData = await bRes.json();
  assert.equal(bData.dispatch.sent, 1);
  assert.equal(bData.dispatch.certificatesCreated, 1);

  const certRes = await fetch(`${BASE_URL}/api/sertifikat`, {
    headers: { Cookie: cookie },
  });
  assert.equal(certRes.status, 200);
  const certData = await certRes.json();
  assert.ok(certData.certificates.length >= 1, 'Sertifikat harus tercatat');

  console.log('Check alur Broadcast, Template, Penerima, dan Sertifikat lulus.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
