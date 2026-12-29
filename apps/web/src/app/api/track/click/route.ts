import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const kampanyeId = searchParams.get('k');
  const penerimaId = searchParams.get('p');
  const targetUrl = searchParams.get('url');

  if (
    kampanyeId &&
    penerimaId &&
    z.string().uuid().safeParse(kampanyeId).success &&
    z.string().uuid().safeParse(penerimaId).success
  ) {
    try {
      const upd = await query(
        `UPDATE kampanye_penerima
         SET diklik_pada = COALESCE(diklik_pada, NOW()),
             jumlah_diklik = jumlah_diklik + 1
         WHERE penerima_id = $1 AND kampanye_id = $2
         RETURNING jumlah_diklik`,
        [penerimaId, kampanyeId]
      );
      if (upd.rows[0]?.jumlah_diklik === 1) {
        await query(
          `UPDATE kampanye SET total_diklik = total_diklik + 1 WHERE kampanye_id = $1`,
          [kampanyeId]
        );
      }
    } catch (err) {
      console.error('Click track error:', err);
    }
  }

  if (targetUrl) {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return NextResponse.redirect(parsed.toString());
      }
    } catch {
      // Abaikan URL tidak valid
    }
  }

  return NextResponse.json({ tracked: true });
}
