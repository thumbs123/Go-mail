import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'crypto';
import { z } from 'zod';
import { catatAudit, requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { sendMail } from '@/lib/mailer';
import { plainTextToEmailHtml } from '@/lib/text-format';

const inviteSchema = z.object({
  email: z.string().trim().email('Alamat email tidak valid').max(255),
  peran: z.enum(['admin_organisasi', 'desainer', 'pengirim', 'pelihat']),
});

const patchMemberSchema = z.object({
  aksi: z.enum(['ubah_peran', 'ubah_status', 'hapus_anggota', 'kirim_ulang_undangan', 'batalkan_undangan']),
  keanggotaan_id: z.string().uuid().optional(),
  undangan_id: z.string().uuid().optional(),
  peran: z.enum(['admin_organisasi', 'desainer', 'pengirim', 'pelihat']).optional(),
  status: z.enum(['aktif', 'nonaktif']).optional(),
});

function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function GET() {
  const guard = await requireFitur('anggota', 'lihat');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const data = await runWithUserRls(user, async (client) => {
    const anggotaRes = await client.query(
      `SELECT k.keanggotaan_id, k.pengguna_id, k.peran, k.status, k.created_at,
              p.email, p.nama, p.last_login_at
       FROM keanggotaan k
       JOIN pengguna p ON p.pengguna_id = k.pengguna_id
       WHERE k.organisasi_id = $1 AND p.deleted_at IS NULL
       ORDER BY
         CASE k.peran
           WHEN 'admin_organisasi' THEN 1
           WHEN 'desainer' THEN 2
           WHEN 'pengirim' THEN 3
           ELSE 4
         END,
         p.nama ASC`,
      [user.organisasi_id]
    );

    const undanganRes = await client.query(
      `SELECT u.undangan_id, u.email, u.peran, u.kedaluwarsa_pada, u.created_at,
              p.nama AS pengundang_nama
       FROM undangan u
       LEFT JOIN pengguna p ON p.pengguna_id = u.diundang_oleh
       WHERE u.organisasi_id = $1
         AND u.diterima_pada IS NULL
         AND u.kedaluwarsa_pada > NOW()
       ORDER BY u.created_at DESC`,
      [user.organisasi_id]
    );

    return {
      anggota: anggotaRes.rows,
      undangan: undanganRes.rows,
    };
  });

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const guard = await requireFitur('anggota', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!user.organisasi_id) {
    return NextResponse.json({ error: 'Organisasi tidak ditemukan' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data undangan tidak valid' },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const peran = parsed.data.peran;
  const rawToken = randomBytes(24).toString('hex');
  const tokenHash = hashInviteToken(rawToken);
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const inviteUrl = `${appUrl}/undangan/${rawToken}`;

  const result = await runWithUserRls(user, async (client) => {
    const existingMember = await client.query(
      `SELECT k.keanggotaan_id, k.status, p.is_admin_pusat
       FROM keanggotaan k
       JOIN pengguna p ON p.pengguna_id = k.pengguna_id
       WHERE k.organisasi_id = $1 AND LOWER(p.email) = $2`,
      [user.organisasi_id, email]
    );
    if (existingMember.rows.length > 0) {
      return { error: 'Email tersebut sudah terdaftar sebagai anggota organisasi ini.', status: 409 as const };
    }

    // Check if inviting an admin_pusat account
    const adminCheck = await client.query(
      `SELECT pengguna_id FROM pengguna WHERE LOWER(email) = $1 AND is_admin_pusat = true AND deleted_at IS NULL`,
      [email]
    );
    if (adminCheck.rows.length > 0) {
      return { error: 'Akun admin pusat tidak dapat diundang ke organisasi', status: 400 as const };
    }

    // Batalkan undangan lama yang belum diterima untuk email sama
    await client.query(
      `DELETE FROM undangan WHERE organisasi_id = $1 AND LOWER(email) = $2 AND diterima_pada IS NULL`,
      [user.organisasi_id, email]
    );

    const ins = await client.query(
      `INSERT INTO undangan (
         organisasi_id, email, peran, token_hash, diundang_oleh, kedaluwarsa_pada
       )
       VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '7 days')
       RETURNING undangan_id, email, peran, kedaluwarsa_pada, created_at`,
      [user.organisasi_id, email, peran, tokenHash, user.pengguna_id]
    );

    await catatAudit(client, {
      organisasiId: user.organisasi_id,
      aktorId: user.pengguna_id,
      aktorPeran: user.peran,
      aksi: 'undang_anggota',
      entitas: 'undangan',
      entitasId: ins.rows[0].undangan_id,
      ringkasan: `${user.nama} mengundang ${email} sebagai ${peran}`,
    });

    return { undangan: ins.rows[0] };
  });

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  // Kirim email undangan jika SMTP default tersedia (simulasi aman jika tidak ada)
  const textBody = `Halo,\n\n${user.nama} mengundang Anda bergabung ke ${user.organisasi_nama || 'Gomail'} dengan peran **${peran}**.\n\n[Tombol: Terima Undangan & Atur Kata Sandi](${inviteUrl})\n\nTautan berlaku 7 hari.`;
  await sendMail({
    to: email,
    subject: `Undangan bergabung ke ${user.organisasi_nama || 'Gomail'}`,
    text: textBody,
    html: plainTextToEmailHtml(textBody),
  }).catch(() => null);

  return NextResponse.json(
    {
      undangan: result.undangan,
      tautan_undangan: inviteUrl,
    },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const guard = await requireFitur('anggota', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  const body = await request.json().catch(() => ({}));
  const parsed = patchMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Permintaan tidak valid' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const appUrl = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  const result = await runWithUserRls(user, async (client) => {
    if (d.aksi === 'kirim_ulang_undangan' && d.undangan_id) {
      const rawToken = randomBytes(24).toString('hex');
      const tokenHash = hashInviteToken(rawToken);
      const res = await client.query(
        `UPDATE undangan
         SET token_hash = $1, kedaluwarsa_pada = NOW() + INTERVAL '7 days'
         WHERE undangan_id = $2 AND organisasi_id = $3 AND diterima_pada IS NULL
         RETURNING undangan_id, email, peran`,
        [tokenHash, d.undangan_id, user.organisasi_id]
      );
      if (res.rows.length === 0) {
        return { error: 'Undangan tidak ditemukan', status: 404 as const };
      }
      const inviteUrl = `${appUrl}/undangan/${rawToken}`;
      return { ok: true, tautan_undangan: inviteUrl, email: res.rows[0].email };
    }

    if (d.aksi === 'batalkan_undangan' && d.undangan_id) {
      const res = await client.query(
        `DELETE FROM undangan WHERE undangan_id = $1 AND organisasi_id = $2 AND diterima_pada IS NULL RETURNING email`,
        [d.undangan_id, user.organisasi_id]
      );
      if (res.rows.length === 0) {
        return { error: 'Undangan tidak ditemukan', status: 404 as const };
      }
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'batalkan_undangan',
        entitas: 'undangan',
        entitasId: d.undangan_id,
        ringkasan: `Membatalkan undangan untuk ${res.rows[0].email}`,
      });
      return { ok: true };
    }

    if (!d.keanggotaan_id) {
      return { error: 'ID anggota wajib disertakan', status: 400 as const };
    }

    const memRes = await client.query(
      `SELECT k.keanggotaan_id, k.pengguna_id, k.peran, k.status, p.email, p.nama
       FROM keanggotaan k
       JOIN pengguna p ON p.pengguna_id = k.pengguna_id
       WHERE k.keanggotaan_id = $1 AND k.organisasi_id = $2`,
      [d.keanggotaan_id, user.organisasi_id]
    );
    if (memRes.rows.length === 0) {
      return { error: 'Anggota tidak ditemukan', status: 404 as const };
    }
    const target = memRes.rows[0];

    if (target.pengguna_id === user.pengguna_id && d.aksi !== 'ubah_peran') {
      return { error: 'Tidak dapat menonaktifkan atau menghapus akun Anda sendiri', status: 400 as const };
    }

    if (d.aksi === 'ubah_peran' && d.peran) {
      if (target.pengguna_id === user.pengguna_id && d.peran !== 'admin_organisasi') {
        return { error: 'Tidak dapat menurunkan peran Admin organisasi milik sendiri', status: 400 as const };
      }
      await client.query(
        `UPDATE keanggotaan SET peran = $1 WHERE keanggotaan_id = $2`,
        [d.peran, d.keanggotaan_id]
      );
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'ubah_peran_anggota',
        entitas: 'keanggotaan',
        entitasId: d.keanggotaan_id,
        ringkasan: `Mengubah peran ${target.nama} (${target.email}) menjadi ${d.peran}`,
      });
      return { ok: true };
    }

    if (d.aksi === 'ubah_status' && d.status) {
      await client.query(
        `UPDATE keanggotaan SET status = $1 WHERE keanggotaan_id = $2`,
        [d.status, d.keanggotaan_id]
      );
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'ubah_status_anggota',
        entitas: 'keanggotaan',
        entitasId: d.keanggotaan_id,
        ringkasan: `Mengubah status ${target.nama} menjadi ${d.status}`,
      });
      return { ok: true };
    }

    if (d.aksi === 'hapus_anggota') {
      await client.query(`DELETE FROM keanggotaan WHERE keanggotaan_id = $1`, [d.keanggotaan_id]);
      await catatAudit(client, {
        organisasiId: user.organisasi_id,
        aktorId: user.pengguna_id,
        aktorPeran: user.peran,
        aksi: 'hapus_anggota',
        entitas: 'keanggotaan',
        entitasId: d.keanggotaan_id,
        ringkasan: `Menghapus ${target.nama} (${target.email}) dari organisasi`,
      });
      return { ok: true };
    }

    return { error: 'Aksi tidak dikenali', status: 400 as const };
  });

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(result);
}
