import { NextRequest, NextResponse } from 'next/server';
import { resolveTxt } from 'dns/promises';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { decryptSecret, encryptSecret } from '@/lib/crypto-secret';
import { sendMail } from '@/lib/mailer';
import { plainTextToEmailHtml } from '@/lib/text-format';

const createSenderSchema = z.object({
  email: z.string().email('Alamat email pengirim tidak valid'),
  nama_tampil: z.string().min(2, 'Nama tampil wajib diisi'),
  jenis: z.enum(['smtp', 'gmail_pribadi', 'google_workspace']).default('smtp'),
  kuota_harian: z.coerce.number().int().min(10).max(50000).default(500),
  jeda_detik: z.coerce.number().int().min(1).max(60).default(3),
  smtp_host: z.string().min(2, 'Host SMTP wajib diisi'),
  smtp_port: z.coerce.number().int().min(1).max(65535).default(587),
  smtp_secure: z.boolean().default(false),
  smtp_user: z.string().min(1, 'Username SMTP wajib diisi'),
  smtp_password: z.string().min(1, 'Kata sandi SMTP wajib diisi'),
});

const patchSenderSchema = z.object({
  action: z.enum(['update', 'verify', 'check_dns', 'delete']),
  pengirim_id: z.string().uuid().optional(),
  nama_tampil: z.string().min(2).optional(),
  kuota_harian: z.coerce.number().int().min(10).max(50000).optional(),
  jeda_detik: z.coerce.number().int().min(1).max(60).optional(),
  smtp_host: z.string().optional(),
  smtp_port: z.coerce.number().int().optional(),
  smtp_secure: z.boolean().optional(),
  smtp_user: z.string().optional(),
  smtp_password: z.string().optional(),
  email_uji: z.string().email().optional(),
  domain: z.string().optional(),
});

async function checkDomainRecords(domain: string) {
  let spf = false;
  let dkim = false;
  let dmarc = false;
  try {
    const rootTxt = await resolveTxt(domain);
    const flat = rootTxt.map((parts) => parts.join(''));
    spf = flat.some((t) => t.toLowerCase().includes('v=spf1'));
  } catch {
    spf = false;
  }
  try {
    const dmarcTxt = await resolveTxt(`_dmarc.${domain}`);
    const flat = dmarcTxt.map((parts) => parts.join(''));
    dmarc = flat.some((t) => t.toLowerCase().includes('v=dmarc1'));
  } catch {
    dmarc = false;
  }
  for (const selector of ['default', 'google', 'mail', 's1', 'selector1']) {
    try {
      const dkimTxt = await resolveTxt(`${selector}._domainkey.${domain}`);
      if (dkimTxt.length > 0) {
        dkim = true;
        break;
      }
    } catch {
      // lanjut selector berikutnya
    }
  }
  return { spf, dkim, dmarc };
}

export async function GET() {
  const guard = await requireFitur('pengirim', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const data = await runWithUserRls(user, async (client) => {
    const senders = await client.query(
      `SELECT p.pengirim_id, p.email, p.nama_tampil, p.jenis, p.status,
              p.kuota_harian, p.jeda_detik, p.smtp_host, p.smtp_port, p.smtp_secure, p.smtp_user,
              p.terverifikasi_pada, p.terakhir_uji_pada, p.created_at,
              COALESCE(h.jumlah_terkirim, 0)::int AS terpakai_hari_ini
       FROM pengirim p
       LEFT JOIN pengirim_pemakaian_harian h
         ON h.pengirim_id = p.pengirim_id AND h.tanggal = CURRENT_DATE
       WHERE p.organisasi_id = $1 AND p.deleted_at IS NULL
       ORDER BY p.created_at ASC`,
      [user.organisasi_id]
    );

    const org = await client.query(
      `SELECT domain_utama, spf_valid, dkim_valid, dmarc_valid, dns_dicek_pada
       FROM organisasi WHERE organisasi_id = $1`,
      [user.organisasi_id]
    );

    return {
      pengirim: senders.rows,
      domain: org.rows[0] || null,
    };
  });

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('pengirim', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json();
  const parsed = createSenderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data pengirim tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const encrypted = encryptSecret({ smtp_password: d.smtp_password });

  try {
    const created = await runWithUserRls(user, async (client) => {
      const res = await client.query(
        `INSERT INTO pengirim (
           organisasi_id, email, nama_tampil, jenis, status, kuota_harian, jeda_detik,
           smtp_host, smtp_port, smtp_secure, smtp_user, rahasia_terenkripsi, created_by
         )
         VALUES ($1, $2, $3, $4, 'belum_diverifikasi', $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING pengirim_id, email, nama_tampil, jenis, status, kuota_harian, jeda_detik, smtp_host, smtp_port, smtp_secure, smtp_user`,
        [
          user.organisasi_id,
          d.email.toLowerCase().trim(),
          d.nama_tampil.trim(),
          d.jenis,
          d.kuota_harian,
          d.jeda_detik,
          d.smtp_host.trim(),
          d.smtp_port,
          d.smtp_secure,
          d.smtp_user.trim(),
          encrypted,
          user.pengguna_id,
        ]
      );

      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'tambah_pengirim',
        entitas: 'pengirim',
        entitasId: res.rows[0].pengirim_id,
        ringkasan: `Menambahkan pengirim ${d.email}`,
      });

      return res.rows[0];
    });

    return NextResponse.json({ pengirim: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error && err.message.includes('duplicate')
      ? 'Alamat email pengirim sudah terdaftar di organisasi ini'
      : 'Gagal menyimpan pengirim';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const guard = await requireFitur('pengirim', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json();
  const parsed = patchSenderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Permintaan tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;

  if (d.action === 'check_dns') {
    const targetDomain = (d.domain || user.domain_utama || '').trim();
    if (!targetDomain) {
      return NextResponse.json({ error: 'Domain utama organisasi belum diisi' }, { status: 400 });
    }
    const dns = await checkDomainRecords(targetDomain);
    await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE organisasi
         SET domain_utama = $1, spf_valid = $2, dkim_valid = $3, dmarc_valid = $4, dns_dicek_pada = NOW()
         WHERE organisasi_id = $5`,
        [targetDomain, dns.spf, dns.dkim, dns.dmarc, user.organisasi_id]
      );
    });
    return NextResponse.json({
      domain_utama: targetDomain,
      spf_valid: dns.spf,
      dkim_valid: dns.dkim,
      dmarc_valid: dns.dmarc,
      dns_dicek_pada: new Date().toISOString(),
    });
  }

  if (!d.pengirim_id) {
    return NextResponse.json({ error: 'pengirim_id wajib diisi' }, { status: 400 });
  }

  if (d.action === 'delete') {
    await runWithUserRls(user, async (client) => {
      await client.query(
        `UPDATE pengirim SET deleted_at = NOW(), status = 'nonaktif' WHERE pengirim_id = $1 AND organisasi_id = $2`,
        [d.pengirim_id, user.organisasi_id]
      );
    });
    return NextResponse.json({ success: true });
  }

  if (d.action === 'verify') {
    const targetEmail = d.email_uji || user.email;
    const result = await runWithUserRls(user, async (client) => {
      const sRes = await client.query(
        `SELECT * FROM pengirim WHERE pengirim_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
        [d.pengirim_id, user.organisasi_id]
      );
      if (sRes.rows.length === 0) throw new Error('Pengirim tidak ditemukan');
      const s = sRes.rows[0];
      const secret = s.rahasia_terenkripsi
        ? decryptSecret<{ smtp_password?: string }>(s.rahasia_terenkripsi)
        : null;

      const mailRes = await sendMail({
        to: targetEmail,
        subject: `Uji verifikasi pengirim ${s.email} - Gomail`,
        text: `Halo,\n\nEmail uji ini dikirim untuk memverifikasi akun pengirim ${s.email} di Gomail.\nJika Anda menerima pesan ini, pengirim siap digunakan untuk kampanye.`,
        html: plainTextToEmailHtml(
          `Halo,\n\nEmail uji ini dikirim untuk memverifikasi akun pengirim ${s.email} di Gomail.\nJika Anda menerima pesan ini, pengirim siap digunakan untuk kampanye.`
        ),
        sender: {
          fromEmail: s.email,
          fromName: s.nama_tampil,
          smtpHost: s.smtp_host,
          smtpPort: s.smtp_port,
          smtpSecure: s.smtp_secure,
          smtpUser: s.smtp_user,
          smtpPassword: secret?.smtp_password || null,
        },
      });

      await client.query(
        `UPDATE pengirim
         SET status = 'aktif', terverifikasi_pada = COALESCE(terverifikasi_pada, NOW()), terakhir_uji_pada = NOW()
         WHERE pengirim_id = $1`,
        [s.pengirim_id]
      );

      return { simulated: mailRes.simulated, targetEmail };
    });

    return NextResponse.json({ success: true, ...result });
  }

  // Update pengaturan pengirim
  const updated = await runWithUserRls(user, async (client) => {
    const sRes = await client.query(
      `SELECT * FROM pengirim WHERE pengirim_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
      [d.pengirim_id, user.organisasi_id]
    );
    if (sRes.rows.length === 0) return null;
    const prev = sRes.rows[0];

    const newSecret = d.smtp_password
      ? encryptSecret({ smtp_password: d.smtp_password })
      : prev.rahasia_terenkripsi;

    const res = await client.query(
      `UPDATE pengirim
       SET nama_tampil = $1,
           kuota_harian = $2,
           jeda_detik = $3,
           smtp_host = $4,
           smtp_port = $5,
           smtp_secure = $6,
           smtp_user = $7,
           rahasia_terenkripsi = $8
       WHERE pengirim_id = $9
       RETURNING pengirim_id, email, nama_tampil, jenis, status, kuota_harian, jeda_detik, smtp_host, smtp_port, smtp_secure, smtp_user`,
      [
        d.nama_tampil ?? prev.nama_tampil,
        d.kuota_harian ?? prev.kuota_harian,
        d.jeda_detik ?? prev.jeda_detik,
        d.smtp_host ?? prev.smtp_host,
        d.smtp_port ?? prev.smtp_port,
        d.smtp_secure ?? prev.smtp_secure,
        d.smtp_user ?? prev.smtp_user,
        newSecret,
        d.pengirim_id,
      ]
    );
    return res.rows[0];
  });

  if (!updated) {
    return NextResponse.json({ error: 'Pengirim tidak ditemukan' }, { status: 404 });
  }
  return NextResponse.json({ pengirim: updated });
}
