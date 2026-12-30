import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { dispatchCampaignBatch } from '@/lib/campaign-runner';
import { decryptSecret } from '@/lib/crypto-secret';
import { sendMail } from '@/lib/mailer';
import { plainTextToEmailHtml, renderVariables } from '@/lib/text-format';

const patchSchema = z.object({
  action: z
    .enum([
      'save_step',
      'send_test',
      'launch',
      'pause',
      'resume',
      'cancel',
      'retry_one',
      'retry_all_failed',
      'fix_recipient_email',
    ])
    .default('save_step'),
  nama: z.string().min(2).optional(),
  langkah_terakhir: z.number().int().min(1).max(5).optional(),
  pengirim_id: z.string().uuid().nullable().optional(),
  nama_tampil_pengirim: z.string().optional(),
  balas_ke: z.string().optional(),
  template_id: z.string().uuid().nullable().optional(),
  subjek: z.string().optional(),
  isi_teks: z.string().optional(),
  pakai_dokumen: z.boolean().optional(),
  dokumen_id: z.string().uuid().nullable().optional(),
  pola_nama_lampiran: z.string().optional(),
  cara_kirim_dokumen: z.enum(['lampiran', 'tautan']).optional(),
  email_uji: z.string().email().optional(),
  dijadwalkan_pada: z.string().nullable().optional(),
  penerima_id: z.string().uuid().optional(),
  email_baru: z.string().email().optional(),
  pemetaan_kolom: z.record(z.string()).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('riwayat', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID kampanye tidak valid' }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const statusPenerima = searchParams.get('status') || 'semua';
  const exportMode = searchParams.get('export');

  const data = await runWithUserRls(user, async (client) => {
    const kRes = await client.query(
      `SELECT k.*,
              p.email AS pengirim_email, p.nama_tampil AS pengirim_nama_akun,
              p.kuota_harian, p.jeda_detik, p.status AS pengirim_status,
              COALESCE(h.jumlah_terkirim, 0)::int AS pengirim_terpakai_hari_ini,
              t.nama AS template_nama,
              d.nama AS dokumen_nama, d.jenis AS dokumen_jenis,
              i.nama_file AS impor_nama_file, i.total_baris AS impor_total_baris,
              i.jumlah_kolom AS impor_jumlah_kolom, i.jumlah_valid AS impor_jumlah_valid,
              i.jumlah_format_salah AS impor_jumlah_format_salah, i.jumlah_duplikat AS impor_jumlah_duplikat,
              i.jumlah_ditekan AS impor_jumlah_ditekan, i.kolom_header AS impor_kolom_header,
              i.pemetaan_kolom AS impor_pemetaan_kolom, i.contoh_baris AS impor_contoh_baris,
              i.baris_dilewati AS impor_baris_dilewati, i.created_at AS impor_created_at
       FROM kampanye k
       LEFT JOIN pengirim p ON p.pengirim_id = k.pengirim_id
       LEFT JOIN pengirim_pemakaian_harian h ON h.pengirim_id = p.pengirim_id AND h.tanggal = CURRENT_DATE
       LEFT JOIN template_email t ON t.template_id = k.template_id
       LEFT JOIN dokumen d ON d.dokumen_id = k.dokumen_id
       LEFT JOIN impor_file i ON i.impor_id = k.impor_id
       WHERE k.kampanye_id = $1 AND k.organisasi_id = $2 AND k.deleted_at IS NULL`,
      [params.id, user.organisasi_id]
    );
    if (kRes.rows.length === 0) return null;

    const pRes = await client.query(
      `SELECT penerima_id, nomor_baris, email, nama, data_variabel, status,
              alasan_status, jumlah_coba, terkirim_pada, dibuka_pada, diklik_pada,
              jumlah_dibuka, jumlah_diklik, updated_at
       FROM kampanye_penerima
       WHERE kampanye_id = $1 AND organisasi_id = $2
       ORDER BY nomor_baris ASC`,
      [params.id, user.organisasi_id]
    );

    return { kampanye: kRes.rows[0], penerima: pRes.rows };
  });

  if (!data) {
    return NextResponse.json({ error: 'Kampanye tidak ditemukan' }, { status: 404 });
  }

  if (exportMode === 'csv' || exportMode === 'failed_csv') {
    const rows =
      exportMode === 'failed_csv'
        ? data.penerima.filter((p) => p.status === 'gagal')
        : data.penerima;
    const header = 'Nama,Email,Status,Alasan,Terkirim Pada,Dibuka,Diklik\n';
    const body = rows
      .map((r) =>
        [
          `"${String(r.nama || '').replace(/"/g, '""')}"`,
          `"${String(r.email || '').replace(/"/g, '""')}"`,
          r.status,
          `"${String(r.alasan_status || '').replace(/"/g, '""')}"`,
          r.terkirim_pada ? new Date(r.terkirim_pada).toISOString() : '',
          r.jumlah_dibuka || 0,
          r.jumlah_diklik || 0,
        ].join(',')
      )
      .join('\n');
    return new NextResponse(header + body, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="kampanye-${params.id.slice(0, 8)}.csv"`,
      },
    });
  }

  const counts = {
    semua: data.penerima.length,
    terkirim: data.penerima.filter((p) => p.status === 'terkirim').length,
    gagal: data.penerima.filter((p) => p.status === 'gagal').length,
    menunggu: data.penerima.filter((p) => p.status === 'menunggu').length,
    dibuka: data.penerima.filter((p) => Boolean(p.dibuka_pada)).length,
    diklik: data.penerima.filter((p) => Boolean(p.diklik_pada)).length,
  };

  const filteredPenerima =
    statusPenerima === 'semua'
      ? data.penerima
      : data.penerima.filter((p) => p.status === statusPenerima);

  return NextResponse.json({
    kampanye: data.kampanye,
    counts,
    penerima: filteredPenerima.slice(0, 200),
    contoh_penerima: data.penerima.slice(0, 5),
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('kirim', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID kampanye tidak valid' }, { status: 400 });
  }

  const body = await request.json();
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Input tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;

  if (d.action === 'send_test') {
    const targetEmail = d.email_uji || user.email;
    const res = await runWithUserRls(user, async (client) => {
      const kRes = await client.query(
        `SELECT k.*, p.email AS pengirim_email, p.nama_tampil AS pengirim_nama,
                p.smtp_host, p.smtp_port, p.smtp_secure, p.smtp_user, p.rahasia_terenkripsi
         FROM kampanye k
         LEFT JOIN pengirim p ON p.pengirim_id = k.pengirim_id
         WHERE k.kampanye_id = $1 AND k.organisasi_id = $2`,
        [params.id, user.organisasi_id]
      );
      if (kRes.rows.length === 0) throw new Error('Kampanye tidak ditemukan');
      const k = kRes.rows[0];
      const firstRec = await client.query(
        `SELECT nama, email, data_variabel FROM kampanye_penerima WHERE kampanye_id = $1 AND organisasi_id = $2 ORDER BY nomor_baris ASC LIMIT 1`,
        [params.id, user.organisasi_id]
      );
      const r = firstRec.rows[0];
      const vars: Record<string, string> = {
        nama: r?.nama || user.nama,
        email: r?.email || targetEmail,
        nomor: 'SERT/UJI/001/2026',
        kegiatan: k.nama,
        ...(r?.data_variabel || {}),
      };
      const subject = `[UJI] ${renderVariables(k.subjek || k.nama, vars)}`;
      const text = renderVariables(k.isi_teks || '', vars);
      const secret = k.rahasia_terenkripsi
        ? decryptSecret<{ smtp_password?: string }>(k.rahasia_terenkripsi)
        : null;

      const mailRes = await sendMail({
        to: targetEmail,
        subject,
        text,
        html: plainTextToEmailHtml(text),
        sender: k.pengirim_email
          ? {
              fromEmail: k.pengirim_email,
              fromName: k.nama_tampil_pengirim || k.pengirim_nama,
              replyTo: k.balas_ke || undefined,
              smtpHost: k.smtp_host,
              smtpPort: k.smtp_port,
              smtpSecure: k.smtp_secure,
              smtpUser: k.smtp_user,
              smtpPassword: secret?.smtp_password || null,
            }
          : undefined,
      });

      await client.query(
        `UPDATE kampanye SET email_uji_terakhir = $1, email_uji_dikirim_pada = NOW() WHERE kampanye_id = $2`,
        [targetEmail, params.id]
      );
      return { simulated: mailRes.simulated, email_uji: targetEmail };
    });
    return NextResponse.json({ success: true, ...res });
  }

  if (d.action === 'launch' || d.action === 'resume') {
    if (d.action === 'launch' && d.dijadwalkan_pada) {
      await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE kampanye SET status = 'terjadwal', dijadwalkan_pada = $1, langkah_terakhir = 5 WHERE kampanye_id = $2 AND organisasi_id = $3`,
        [new Date(d.dijadwalkan_pada!), params.id, user.organisasi_id]
      );
      });
      return NextResponse.json({ success: true, status: 'terjadwal' });
    }

    const result = await runWithUserRls(user, async (client) => {
      const batch = await dispatchCampaignBatch(client, {
        kampanyeId: params.id,
        organisasiId: user.organisasi_id!,
      });
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: d.action === 'launch' ? 'kirim_kampanye' : 'lanjut_kampanye',
        entitas: 'kampanye',
        entitasId: params.id,
        ringkasan: `Menjalankan kampanye (${batch.sent} terkirim, ${batch.failed} gagal)`,
      });
      return batch;
    });
    return NextResponse.json({ success: true, ...result });
  }

  if (d.action === 'pause') {
    await runWithUserRls(user, async (client) => {
      await client.query(`UPDATE kampanye SET status = 'dijeda' WHERE kampanye_id = $1 AND organisasi_id = $2`, [params.id, user.organisasi_id]);
    });
    return NextResponse.json({ success: true, status: 'dijeda' });
  }

  if (d.action === 'cancel') {
    await runWithUserRls(user, async (client) => {
      await client.query(`UPDATE kampanye SET status = 'dibatalkan' WHERE kampanye_id = $1 AND organisasi_id = $2`, [
        params.id, user.organisasi_id
      ]);
    });
    return NextResponse.json({ success: true, status: 'dibatalkan' });
  }

  if (d.action === 'fix_recipient_email') {
    if (!d.penerima_id || !d.email_baru) {
      return NextResponse.json({ error: 'penerima_id dan email_baru wajib diisi' }, { status: 400 });
    }
    const result = await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE kampanye_penerima
         SET email = $1, status = 'menunggu', alasan_status = NULL
         WHERE penerima_id = $2 AND kampanye_id = $3 AND organisasi_id = $4`,
        [d.email_baru!.toLowerCase().trim(), d.penerima_id, params.id, user.organisasi_id]
      );
      return dispatchCampaignBatch(client, {
        kampanyeId: params.id,
        organisasiId: user.organisasi_id!,
        penerimaIds: [d.penerima_id!],
      });
    });
    return NextResponse.json({ success: true, ...result });
  }

  if (d.action === 'retry_one' && d.penerima_id) {
    const result = await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE kampanye_penerima SET status = 'menunggu', alasan_status = NULL WHERE penerima_id = $1 AND kampanye_id = $2 AND organisasi_id = $3`,
        [d.penerima_id, params.id, user.organisasi_id]
      );
      return dispatchCampaignBatch(client, {
        kampanyeId: params.id,
        organisasiId: user.organisasi_id!,
        penerimaIds: [d.penerima_id!],
      });
    });
    return NextResponse.json({ success: true, ...result });
  }

  if (d.action === 'retry_all_failed') {
    const result = await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE kampanye_penerima SET status = 'menunggu', alasan_status = NULL WHERE kampanye_id = $1 AND organisasi_id = $2 AND status = 'gagal'`,
        [params.id, user.organisasi_id]
      );
      return dispatchCampaignBatch(client, {
        kampanyeId: params.id,
        organisasiId: user.organisasi_id!,
      });
    });
    return NextResponse.json({ success: true, ...result });
  }

  // save_step
  const updated = await runWithUserRls(user, async (client) => {
    const curRes = await client.query(`SELECT * FROM kampanye WHERE kampanye_id = $1 AND organisasi_id = $2`, [params.id, user.organisasi_id]);
    if (curRes.rows.length === 0) return null;
    const cur = curRes.rows[0];

    let nextVersiId = cur.dokumen_versi_id;
    const nextDokId = d.dokumen_id !== undefined ? d.dokumen_id : cur.dokumen_id;
    if (d.dokumen_id && d.dokumen_id !== cur.dokumen_id) {
      const dvRes = await client.query(
        `SELECT dv.versi_id FROM dokumen doc
         JOIN dokumen_versi dv ON dv.dokumen_id = doc.dokumen_id AND dv.nomor_versi = doc.versi_aktif
         WHERE doc.dokumen_id = $1 AND doc.organisasi_id = $2`,
        [d.dokumen_id, user.organisasi_id]
      );
      nextVersiId = dvRes.rows[0]?.versi_id || null;
    } else if (d.dokumen_id === null) {
      nextVersiId = null;
    }

    if (d.pengirim_id && d.pengirim_id !== cur.pengirim_id) {
      const pVerify = await client.query(
        `SELECT pengirim_id FROM pengirim WHERE pengirim_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [d.pengirim_id, user.organisasi_id]
      );
      if (pVerify.rows.length === 0) {
        throw new Error('Pengirim tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    if (d.template_id && d.template_id !== cur.template_id) {
      const tVerify = await client.query(
        `SELECT template_id FROM template_email WHERE template_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [d.template_id, user.organisasi_id]
      );
      if (tVerify.rows.length === 0) {
        throw new Error('Template tidak ditemukan atau bukan milik organisasi Anda');
      }
    }

    if (d.pemetaan_kolom && cur.impor_id) {
      await client.query(`UPDATE impor_file SET pemetaan_kolom = $1 WHERE impor_id = $2 AND organisasi_id = $3`, [
        JSON.stringify(d.pemetaan_kolom),
        cur.impor_id,
        user.organisasi_id,
      ]);
    }

    const res = await client.query(
      `UPDATE kampanye
       SET nama = $1,
           langkah_terakhir = $2,
           pengirim_id = $3,
           nama_tampil_pengirim = $4,
           balas_ke = $5,
           template_id = $6,
           subjek = $7,
           isi_teks = $8,
           pakai_dokumen = $9,
           dokumen_id = $10,
           dokumen_versi_id = $11,
           pola_nama_lampiran = $12,
           cara_kirim_dokumen = $13
       WHERE kampanye_id = $14
       RETURNING *`,
      [
        d.nama?.trim() ?? cur.nama,
        d.langkah_terakhir ?? cur.langkah_terakhir,
        d.pengirim_id !== undefined ? d.pengirim_id : cur.pengirim_id,
        d.nama_tampil_pengirim !== undefined ? d.nama_tampil_pengirim : cur.nama_tampil_pengirim,
        d.balas_ke !== undefined ? d.balas_ke : cur.balas_ke,
        d.template_id !== undefined ? d.template_id : cur.template_id,
        d.subjek !== undefined ? d.subjek : cur.subjek,
        d.isi_teks !== undefined ? d.isi_teks : cur.isi_teks,
        d.pakai_dokumen !== undefined ? d.pakai_dokumen : cur.pakai_dokumen,
        nextDokId,
        nextVersiId,
        d.pola_nama_lampiran !== undefined ? d.pola_nama_lampiran : cur.pola_nama_lampiran,
        d.cara_kirim_dokumen !== undefined ? d.cara_kirim_dokumen : cur.cara_kirim_dokumen,
        params.id,
      ]
    );
    return res.rows[0];
  });

  if (!updated) {
    return NextResponse.json({ error: 'Kampanye tidak ditemukan' }, { status: 404 });
  }
  return NextResponse.json({ kampanye: updated });
}
