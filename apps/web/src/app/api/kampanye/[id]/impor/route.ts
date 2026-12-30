import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireFitur, runWithUserRls } from '@/lib/auth-guard';
import { autoGuessMapping, isValidEmail, parseRecipientFile } from '@/lib/spreadsheet';

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const guard = await requireFitur('kirim', 'kelola');
  if (guard instanceof NextResponse) return guard;
  const { user } = guard;

  if (!z.string().uuid().safeParse(params.id).success) {
    return NextResponse.json({ error: 'ID kampanye tidak valid' }, { status: 400 });
  }

  const formData = await request.formData();
  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: 'Pilih file .xlsx atau .csv terlebih dahulu' }, { status: 400 });
  }

  let parsed;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    parsed = parseRecipientFile(file.name, buffer);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membaca file' },
      { status: 400 }
    );
  }

  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    return NextResponse.json(
      { error: 'File kosong atau baris pertama tidak memiliki nama kolom' },
      { status: 400 }
    );
  }

  const pemetaan = autoGuessMapping(parsed.headers);
  const emailCol = Object.entries(pemetaan).find(([, v]) => v === 'email')?.[0] || parsed.headers[0];
  if (!Object.values(pemetaan).includes('email')) {
    pemetaan[emailCol] = 'email';
  }

  const result = await runWithUserRls(user, async (client) => {
    const kCheck = await client.query(
      `SELECT kampanye_id FROM kampanye WHERE kampanye_id = $1 AND organisasi_id = $2 AND deleted_at IS NULL`,
      [params.id, user.organisasi_id]
    );
    if (kCheck.rows.length === 0) {
      throw new Error('Kampanye tidak ditemukan');
    }

    const supRes = await client.query(`SELECT email FROM daftar_tekan WHERE organisasi_id = $1`, [user.organisasi_id]);
    const suppressed = new Set(supRes.rows.map((r) => String(r.email).toLowerCase()));

    const seen = new Set<string>();
    const validRows: {
      nomor_baris: number;
      email: string;
      nama: string;
      data_variabel: Record<string, string>;
    }[] = [];
    const skippedRows: { baris: number; email: string; alasan: string }[] = [];

    let formatSalah = 0;
    let duplikat = 0;
    let ditekan = 0;

    parsed.rows.forEach((rawRow, index) => {
      const baris = index + 2;
      const email = (rawRow[emailCol] || '').trim().toLowerCase();

      if (!isValidEmail(email)) {
        formatSalah++;
        skippedRows.push({ baris, email: email || '(kosong)', alasan: 'Format email salah' });
        return;
      }
      if (seen.has(email)) {
        duplikat++;
        skippedRows.push({ baris, email, alasan: 'Email duplikat' });
        return;
      }
      if (suppressed.has(email)) {
        ditekan++;
        skippedRows.push({ baris, email, alasan: 'Ada di daftar tekan' });
        return;
      }
      seen.add(email);

      const vars: Record<string, string> = {};
      for (const [col, target] of Object.entries(pemetaan)) {
        if (target && target !== 'email') {
          vars[target] = rawRow[col] || '';
        }
      }
      validRows.push({
        nomor_baris: validRows.length + 1,
        email,
        nama: vars.nama || email.split('@')[0],
        data_variabel: vars,
      });
    });

    const imporRes = await client.query(
      `INSERT INTO impor_file (
         organisasi_id, nama_file, total_baris, jumlah_kolom, jumlah_valid,
         jumlah_format_salah, jumlah_duplikat, jumlah_ditekan,
         kolom_header, pemetaan_kolom, contoh_baris, baris_dilewati, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        user.organisasi_id,
        file.name,
        parsed.rows.length,
        parsed.headers.length,
        validRows.length,
        formatSalah,
        duplikat,
        ditekan,
        parsed.headers,
        JSON.stringify(pemetaan),
        JSON.stringify(parsed.rows.slice(0, 3)),
        JSON.stringify(skippedRows.slice(0, 200)),
        user.pengguna_id,
      ]
    );
    const impor = imporRes.rows[0];

    await client.query(`DELETE FROM kampanye_penerima WHERE kampanye_id = $1 AND organisasi_id = $2`, [params.id, user.organisasi_id]);

    for (const vr of validRows) {
      await client.query(
        `INSERT INTO kampanye_penerima (
           organisasi_id, kampanye_id, nomor_baris, email, nama, data_variabel, status
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'menunggu')`,
        [
          user.organisasi_id,
          params.id,
          vr.nomor_baris,
          vr.email,
          vr.nama,
          JSON.stringify(vr.data_variabel),
        ]
      );
    }

    await client.query(
      `UPDATE kampanye
       SET impor_id = $1, total_penerima = $2, total_terkirim = 0, total_gagal = 0
       WHERE kampanye_id = $3 AND organisasi_id = $4`,
      [impor.impor_id, validRows.length, params.id, user.organisasi_id]
    );

    return { impor, total_valid: validRows.length };
  });

  return NextResponse.json(result);
}
