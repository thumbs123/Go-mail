import { NextResponse } from 'next/server';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';

export async function GET() {
  const guard = await requireFitur('beranda', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const data = await runWithUserRls(user, async (client) => {
    const orgRes = await client.query(
      `SELECT nama, domain_utama, spf_valid, dkim_valid, dmarc_valid
       FROM organisasi WHERE organisasi_id = $1`,
      [user.organisasi_id]
    );
    const org = orgRes.rows[0];

    const kpiNow = await client.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'terkirim' AND terkirim_pada >= NOW() - INTERVAL '30 days')::int AS terkirim_30,
         COUNT(*) FILTER (WHERE status = 'terkirim' AND terkirim_pada >= NOW() - INTERVAL '60 days' AND terkirim_pada < NOW() - INTERVAL '30 days')::int AS terkirim_prev,
         COUNT(*) FILTER (WHERE status = 'gagal' AND updated_at >= NOW() - INTERVAL '30 days')::int AS gagal_30,
         COUNT(*) FILTER (WHERE dibuka_pada IS NOT NULL AND terkirim_pada >= NOW() - INTERVAL '30 days')::int AS dibuka_30,
         COUNT(*) FILTER (WHERE diklik_pada IS NOT NULL AND terkirim_pada >= NOW() - INTERVAL '30 days')::int AS diklik_30
       FROM kampanye_penerima
       WHERE organisasi_id = $1`,
      [user.organisasi_id]
    );

    const docRes = await client.query(
      `SELECT
         COUNT(*)::int AS total_dokumen,
         COUNT(DISTINCT kampanye_id)::int AS jumlah_kampanye,
         COALESCE(SUM(jumlah_verifikasi), 0)::int AS total_verifikasi
       FROM dokumen_terbit
       WHERE organisasi_id = $1 AND created_at >= NOW() - INTERVAL '30 days'`,
      [user.organisasi_id]
    );

    const dailyRes = await client.query(
      `SELECT d::date AS tanggal,
              COALESCE(SUM(CASE WHEN kp.status = 'terkirim' THEN 1 ELSE 0 END), 0)::int AS terkirim,
              COALESCE(SUM(CASE WHEN kp.dibuka_pada IS NOT NULL THEN 1 ELSE 0 END), 0)::int AS dibuka
       FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, INTERVAL '1 day') d
       LEFT JOIN kampanye_penerima kp ON DATE(kp.terkirim_pada) = d::date AND kp.organisasi_id = $1
       GROUP BY d::date
       ORDER BY d::date ASC`,
      [user.organisasi_id]
    );

    const pengirimRes = await client.query(
      `SELECT p.pengirim_id, p.email, p.nama_tampil, p.jenis, p.status, p.kuota_harian,
              COALESCE(h.jumlah_terkirim, 0)::int AS terpakai_hari_ini
       FROM pengirim p
       LEFT JOIN pengirim_pemakaian_harian h
         ON h.pengirim_id = p.pengirim_id AND h.tanggal = CURRENT_DATE
       WHERE p.organisasi_id = $1 AND p.deleted_at IS NULL
       ORDER BY p.created_at ASC`,
      [user.organisasi_id]
    );

    const kampanyeRes = await client.query(
      `SELECT k.kampanye_id, k.nama, k.status, k.total_penerima, k.total_terkirim,
              k.total_gagal, k.total_dibuka, k.total_diklik, k.dijadwalkan_pada, k.created_at,
              p.email AS pengirim_email
       FROM kampanye k
       LEFT JOIN pengirim p ON p.pengirim_id = k.pengirim_id
       WHERE k.organisasi_id = $1 AND k.deleted_at IS NULL
       ORDER BY k.created_at DESC
       LIMIT 5`,
      [user.organisasi_id]
    );

    const perhatian: { jenis: string; pesan: string; tautan: string; labelAksi: string }[] = [];
    for (const s of pengirimRes.rows) {
      const rasio = s.kuota_harian > 0 ? s.terpakai_hari_ini / s.kuota_harian : 0;
      if (s.status === 'aktif' && rasio >= 0.85) {
        perhatian.push({
          jenis: 'kuota',
          pesan: `Pengirim ${s.email} hampir mencapai batas harian (${s.terpakai_hari_ini}/${s.kuota_harian}).`,
          tautan: '/dashboard/pengirim',
          labelAksi: 'Atur pengirim',
        });
      }
      if (s.status === 'belum_diverifikasi') {
        perhatian.push({
          jenis: 'verifikasi',
          pesan: `Pengirim ${s.email} belum diverifikasi dengan email uji.`,
          tautan: '/dashboard/pengirim',
          labelAksi: 'Verifikasi',
        });
      }
    }
    if (org && !org.dmarc_valid) {
      perhatian.push({
        jenis: 'dns',
        pesan: `DMARC untuk ${org.domain_utama || 'domain organisasi'} belum diatur, email massal berisiko masuk spam.`,
        tautan: '/dashboard/pengirim',
        labelAksi: 'Cek domain',
      });
    }
    for (const c of kampanyeRes.rows) {
      if (c.status === 'dijeda') {
        perhatian.push({
          jenis: 'kampanye',
          pesan: `Kampanye "${c.nama}" sedang dijeda.`,
          tautan: `/dashboard/riwayat/${c.kampanye_id}`,
          labelAksi: 'Lanjutkan',
        });
      }
    }

    const kpi = kpiNow.rows[0];
    const doc = docRes.rows[0];
    const prev = Number(kpi.terkirim_prev || 0);
    const curr = Number(kpi.terkirim_30 || 0);
    const trenPersen = prev > 0 ? Math.round(((curr - prev) / prev) * 100) : curr > 0 ? 100 : 0;

    return {
      organisasi: org,
      kpi: {
        email_terkirim: curr,
        tren_persen: trenPersen,
        email_gagal: Number(kpi.gagal_30 || 0),
        email_dibuka: Number(kpi.dibuka_30 || 0),
        email_diklik: Number(kpi.diklik_30 || 0),
        dokumen_terbit: Number(doc.total_dokumen || 0),
        kampanye_dokumen: Number(doc.jumlah_kampanye || 0),
        dokumen_diverifikasi: Number(doc.total_verifikasi || 0),
      },
      grafik_harian: dailyRes.rows,
      pengirim: pengirimRes.rows,
      kampanye_terbaru: kampanyeRes.rows,
      perhatian: perhatian.slice(0, 5),
    };
  });

  return NextResponse.json(data);
}
