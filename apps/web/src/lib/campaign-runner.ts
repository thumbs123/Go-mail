import { randomBytes } from 'crypto';
import { PoolClient } from 'pg';
import { decryptSecret } from '@/lib/crypto-secret';
import { sendMail, SenderConfig } from '@/lib/mailer';
import { plainTextToEmailHtml, renderVariables } from '@/lib/text-format';
import {
  ElemenBarcode,
  ElemenVariabel,
  generateCertificatePdf,
} from '@/lib/certificate';
import { readStoredFile } from '@/lib/storage';

export interface RunCampaignResult {
  sent: number;
  failed: number;
  remaining: number;
  quotaReached: boolean;
  simulated: boolean;
  status: string;
}

export async function dispatchCampaignBatch(
  client: PoolClient,
  params: {
    kampanyeId: string;
    organisasiId: string;
    penerimaIds?: string[];
    maxPerBatch?: number;
  }
): Promise<RunCampaignResult> {
  const kRes = await client.query(
    `SELECT k.*,
            o.nama AS organisasi_nama,
            p.email AS pengirim_email, p.nama_tampil AS pengirim_nama, p.jenis AS pengirim_jenis,
            p.kuota_harian, p.jeda_detik, p.smtp_host, p.smtp_port, p.smtp_secure,
            p.smtp_user, p.rahasia_terenkripsi, p.status AS pengirim_status,
            dv.tata_letak AS dokumen_tata_letak,
            dv.lebar_pt AS dokumen_lebar_pt,
            dv.tinggi_pt AS dokumen_tinggi_pt,
            b.path_penyimpanan AS latar_path
     FROM kampanye k
     JOIN organisasi o ON o.organisasi_id = k.organisasi_id
     LEFT JOIN pengirim p ON p.pengirim_id = k.pengirim_id
     LEFT JOIN dokumen_versi dv ON dv.versi_id = k.dokumen_versi_id
     LEFT JOIN berkas b ON b.berkas_id = dv.berkas_latar_id
     WHERE k.kampanye_id = $1 AND k.organisasi_id = $2 AND k.deleted_at IS NULL`,
    [params.kampanyeId, params.organisasiId]
  );

  if (kRes.rows.length === 0) {
    throw new Error('Kampanye tidak ditemukan');
  }

  const k = kRes.rows[0];
  if (!k.pengirim_id || !k.pengirim_email) {
    throw new Error('Akun pengirim belum dipilih untuk kampanye ini');
  }
  if (k.pengirim_status !== 'aktif') {
    throw new Error('Akun pengirim belum terverifikasi');
  }

  // Muat elemen variabel, barcode, dan gambar latar dokumen satu kali per batch
  let docVariabel: ElemenVariabel[] = [];
  let docBarcodes: ElemenBarcode[] = [];
  let backgroundImage: Buffer | null = null;
  if (k.pakai_dokumen && k.dokumen_versi_id) {
    const vRes = await client.query(
      `SELECT kunci, label, wajib, gaya FROM dokumen_variabel WHERE versi_id = $1`,
      [k.dokumen_versi_id]
    );
    docVariabel = vRes.rows;

    const barRes = await client.query(
      `SELECT tujuan, jenis_kode, variabel_sumber, x, y, ukuran FROM dokumen_barcode WHERE versi_id = $1`,
      [k.dokumen_versi_id]
    );
    docBarcodes = barRes.rows;

    if (k.latar_path) {
      try {
        backgroundImage = await readStoredFile(k.latar_path);
      } catch {
        backgroundImage = null;
      }
    }
  }

  // Cek pemakaian kuota hari ini
  await client.query(
    `INSERT INTO pengirim_pemakaian_harian (organisasi_id, pengirim_id, tanggal, jumlah_terkirim, jumlah_gagal)
     VALUES ($1, $2, CURRENT_DATE, 0, 0)
     ON CONFLICT (pengirim_id, tanggal) DO NOTHING`,
    [params.organisasiId, k.pengirim_id]
  );

  const usageRes = await client.query(
    `SELECT jumlah_terkirim FROM pengirim_pemakaian_harian
     WHERE pengirim_id = $1 AND tanggal = CURRENT_DATE`,
    [k.pengirim_id]
  );
  const usedToday = Number(usageRes.rows[0]?.jumlah_terkirim || 0);
  const sisaKuota = Math.max(0, Number(k.kuota_harian || 500) - usedToday);

  const batchLimit = Math.min(params.maxPerBatch ?? 100, sisaKuota);
  if (batchLimit <= 0) {
    await client.query(
      `UPDATE kampanye SET status = 'dijeda' WHERE kampanye_id = $1`,
      [k.kampanye_id]
    );
    const remRes = await client.query(
      `SELECT COUNT(*)::int AS cnt FROM kampanye_penerima WHERE kampanye_id = $1 AND status = 'menunggu'`,
      [k.kampanye_id]
    );
    return {
      sent: 0,
      failed: 0,
      remaining: remRes.rows[0].cnt,
      quotaReached: true,
      simulated: false,
      status: 'dijeda',
    };
  }

  const recQuery = params.penerimaIds?.length
    ? await client.query(
        `SELECT * FROM kampanye_penerima
         WHERE kampanye_id = $1 AND organisasi_id = $2 AND penerima_id = ANY($3::uuid[])
         ORDER BY nomor_baris ASC
         LIMIT $4`,
        [k.kampanye_id, params.organisasiId, params.penerimaIds, batchLimit]
      )
    : await client.query(
        `SELECT * FROM kampanye_penerima
         WHERE kampanye_id = $1 AND organisasi_id = $2 AND status = 'menunggu'
         ORDER BY nomor_baris ASC
         LIMIT $3`,
        [k.kampanye_id, params.organisasiId, batchLimit]
      );

  const secret = k.rahasia_terenkripsi
    ? decryptSecret<{ smtp_password?: string }>(k.rahasia_terenkripsi)
    : null;

  const senderConfig: SenderConfig = {
    fromEmail: k.pengirim_email,
    fromName: k.nama_tampil_pengirim || k.pengirim_nama,
    replyTo: k.balas_ke || undefined,
    smtpHost: k.smtp_host,
    smtpPort: k.smtp_port,
    smtpSecure: k.smtp_secure,
    smtpUser: k.smtp_user,
    smtpPassword: secret?.smtp_password || null,
  };

  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let sent = 0;
  let failed = 0;
  let simulated = false;

  for (const r of recQuery.rows) {
    const rawVars: Record<string, string> = {
      nama: r.nama || '',
      email: r.email || '',
      kegiatan: k.nama || '',
      ...(typeof r.data_variabel === 'object' && r.data_variabel ? r.data_variabel : {}),
    };

    const nomorDokumen =
      rawVars.nomor || `DOC-${dateTag}-${randomBytes(3).toString('hex').toUpperCase()}`;
    rawVars.nomor = nomorDokumen;

    let attachments: { filename: string; content: Buffer; contentType?: string }[] | undefined;
    let bodyText = renderVariables(k.isi_teks || '', rawVars);

    if (k.pakai_dokumen && k.dokumen_id) {
      const kodeVerifikasi = randomBytes(10).toString('hex');
      await client.query(
        `INSERT INTO dokumen_terbit (
           organisasi_id, kampanye_id, penerima_id, dokumen_id, versi_id,
           kode_verifikasi, nomor_dokumen, nama_penerima, nama_kegiatan, nama_penerbit
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          params.organisasiId,
          k.kampanye_id,
          r.penerima_id,
          k.dokumen_id,
          k.dokumen_versi_id,
          kodeVerifikasi,
          nomorDokumen,
          r.nama || r.email,
          k.nama,
          k.organisasi_nama,
        ]
      );

      if (k.cara_kirim_dokumen === 'tautan') {
        bodyText += `\n\n[Tombol: Unduh & Verifikasi Dokumen](${appUrl}/verifikasi/${kodeVerifikasi})`;
      } else {
        const pdfBuffer = await generateCertificatePdf({
          serialNumber: nomorDokumen,
          recipientName: r.nama || r.email,
          recipientEmail: r.email,
          broadcastTitle: k.nama,
          organisationName: k.organisasi_nama,
          issuedAt: new Date(),
          pageWidthPt: k.dokumen_lebar_pt ? Number(k.dokumen_lebar_pt) : undefined,
          pageHeightPt: k.dokumen_tinggi_pt ? Number(k.dokumen_tinggi_pt) : undefined,
          backgroundImage,
          verificationCode: kodeVerifikasi,
          verificationUrl: `${appUrl}/verifikasi/${kodeVerifikasi}`,
          layout: k.dokumen_tata_letak || undefined,
          variabel: docVariabel,
          barcodes: docBarcodes,
          variables: rawVars,
        });
        const baseName = renderVariables(
          k.pola_nama_lampiran || 'Dokumen_{{nama}}.pdf',
          rawVars
        ).replace(/[^a-zA-Z0-9._-]/g, '_');
        const filename = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;
        attachments = [{ filename, content: pdfBuffer, contentType: 'application/pdf' }];
      }
    }

    const subject = renderVariables(k.subjek || k.nama, rawVars);
    const html = plainTextToEmailHtml(bodyText, {
      trackingOpenPixelUrl: `${appUrl}/api/track/open?k=${k.kampanye_id}&p=${r.penerima_id}`,
      trackingClickBase: `${appUrl}/api/track/click?k=${k.kampanye_id}&p=${r.penerima_id}`,
    });

    try {
      const info = await sendMail({
        to: r.email,
        subject,
        html,
        text: bodyText,
        sender: senderConfig,
        attachments,
      });
      if (info.simulated) simulated = true;
      sent++;

      await client.query(
        `UPDATE kampanye_penerima
         SET status = 'terkirim',
             alasan_status = NULL,
             jumlah_coba = jumlah_coba + 1,
             terkirim_pada = NOW()
         WHERE penerima_id = $1`,
        [r.penerima_id]
      );

      await client.query(
        `INSERT INTO percobaan_kirim (
           organisasi_id, kampanye_id, penerima_id, pengirim_id,
           percobaan_ke, status, pesan_hasil, message_id, simulasi
         )
         VALUES ($1, $2, $3, $4, $5, 'berhasil', 'Email diterima server tujuan', $6, $7)`,
        [
          params.organisasiId,
          k.kampanye_id,
          r.penerima_id,
          k.pengirim_id,
          Number(r.jumlah_coba || 0) + 1,
          info.messageId,
          info.simulated,
        ]
      );
    } catch (err) {
      failed++;
      const errMsg = err instanceof Error ? err.message : 'Gagal mengirim ke server tujuan';
      await client.query(
        `UPDATE kampanye_penerima
         SET status = 'gagal',
             alasan_status = $1,
             jumlah_coba = jumlah_coba + 1
         WHERE penerima_id = $2`,
        [errMsg, r.penerima_id]
      );

      await client.query(
        `INSERT INTO percobaan_kirim (
           organisasi_id, kampanye_id, penerima_id, pengirim_id,
           percobaan_ke, status, pesan_hasil
         )
         VALUES ($1, $2, $3, $4, $5, 'gagal_permanen', $6)`,
        [
          params.organisasiId,
          k.kampanye_id,
          r.penerima_id,
          k.pengirim_id,
          Number(r.jumlah_coba || 0) + 1,
          errMsg,
        ]
      );
    }
  }

  // Perbarui pemakaian harian pengirim
  if (sent > 0 || failed > 0) {
    await client.query(
      `UPDATE pengirim_pemakaian_harian
       SET jumlah_terkirim = jumlah_terkirim + $1,
           jumlah_gagal = jumlah_gagal + $2
       WHERE pengirim_id = $3 AND tanggal = CURRENT_DATE`,
      [sent, failed, k.pengirim_id]
    );
  }

  // Hitung ulang total status kampanye
  const statRes = await client.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'terkirim')::int AS terkirim,
       COUNT(*) FILTER (WHERE status = 'gagal')::int AS gagal,
       COUNT(*) FILTER (WHERE status = 'menunggu')::int AS menunggu,
       COUNT(*)::int AS total
     FROM kampanye_penerima
     WHERE kampanye_id = $1`,
    [k.kampanye_id]
  );

  const st = statRes.rows[0];
  let nextStatus = k.status;
  if (st.menunggu === 0) {
    nextStatus = 'selesai';
  } else if (sent + usedToday >= Number(k.kuota_harian || 500)) {
    nextStatus = 'dijeda';
  } else {
    nextStatus = 'berjalan';
  }

  await client.query(
    `UPDATE kampanye
     SET status = $1,
         total_terkirim = $2,
         total_gagal = $3,
         total_penerima = $4,
         mulai_pada = COALESCE(mulai_pada, NOW()),
         selesai_pada = CASE WHEN $1 = 'selesai' THEN NOW() ELSE selesai_pada END
     WHERE kampanye_id = $5`,
    [nextStatus, st.terkirim, st.gagal, st.total, k.kampanye_id]
  );

  return {
    sent,
    failed,
    remaining: st.menunggu,
    quotaReached: nextStatus === 'dijeda' && st.menunggu > 0,
    simulated,
    status: nextStatus,
  };
}
