import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db';

export async function GET(
  _request: NextRequest,
  { params }: { params: { token: string } }
) {
  const token = params.token?.trim();
  if (!token || token.length < 16) {
    return NextResponse.json({ error: 'Token pindai tidak valid' }, { status: 400 });
  }

  try {
    const res = await query(
      `SELECT a.acara_id, a.organisasi_id, a.nama, a.lokasi, a.mulai_pada, a.selesai_pada, a.status,
              (SELECT COUNT(*)::int FROM kehadiran kh WHERE kh.acara_id = a.acara_id) AS jumlah_hadir
       FROM acara a
       WHERE a.token_pindai = $1
       LIMIT 1`,
      [token]
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Acara tidak ditemukan' }, { status: 404 });
    }

    const acara = res.rows[0];
    if (acara.status !== 'aktif') {
      return NextResponse.json({ error: 'Acara sudah ditutup' }, { status: 400 });
    }

    return NextResponse.json({ acara });
  } catch (err) {
    console.error('Get acara error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}

const pindaiSchema = z.object({
  kode_peserta: z.string().trim().min(3).max(120),
  nama_peserta: z.string().trim().min(2).max(255).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: { token: string } }
) {
  const token = params.token?.trim();
  if (!token || token.length < 16) {
    return NextResponse.json({ error: 'Token pindai tidak valid' }, { status: 400 });
  }

  const body = await request.json().catch(() => ({}));
  const parsed = pindaiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Data pindai tidak valid' },
      { status: 400 }
    );
  }

  try {
    const acaraRes = await query(
      `SELECT a.acara_id, a.organisasi_id, a.nama, a.status
       FROM acara a
       WHERE a.token_pindai = $1
       LIMIT 1`,
      [token]
    );

    if (acaraRes.rows.length === 0) {
      return NextResponse.json({ error: 'Acara tidak ditemukan' }, { status: 404 });
    }

    const acara = acaraRes.rows[0];
    if (acara.status !== 'aktif') {
      return NextResponse.json({ error: 'Acara sudah ditutup', status: 'closed' }, { status: 400 });
    }

    // Cek duplikat
    const dupRes = await query(
      `SELECT kehadiran_id, nama_peserta, dipindai_pada
       FROM kehadiran
       WHERE acara_id = $1 AND kode_peserta = $2
       LIMIT 1`,
      [acara.acara_id, parsed.data.kode_peserta]
    );

    if (dupRes.rows.length > 0) {
      const dup = dupRes.rows[0];
      return NextResponse.json({
        status: 'duplicate',
        pesan: `${dup.nama_peserta} sudah hadir dicatat pada ${new Date(dup.dipindai_pada).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
        kehadiran: dup,
      });
    }

    // Catat kehadiran baru
    const insertRes = await query(
      `INSERT INTO kehadiran (
         organisasi_id, acara_id, kode_peserta, nama_peserta, dipindai_pada
       )
       VALUES ($1, $2, $3, $4, NOW())
       RETURNING *`,
      [
        acara.organisasi_id,
        acara.acara_id,
        parsed.data.kode_peserta,
        parsed.data.nama_peserta || parsed.data.kode_peserta,
      ]
    );

    const kehadiran = insertRes.rows[0];

    // Hitung total kehadiran
    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM kehadiran WHERE acara_id = $1`,
      [acara.acara_id]
    );

    return NextResponse.json({
      status: 'success',
      pesan: `${kehadiran.nama_peserta} berhasil dicatat hadir`,
      kehadiran,
      total_hadir: countRes.rows[0].total,
    });
  } catch (err) {
    console.error('Pindai error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
