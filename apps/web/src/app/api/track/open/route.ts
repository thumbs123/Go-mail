import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query } from '@/lib/db';

const PIXEL_GIF = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const kampanyeId = searchParams.get('k');
  const penerimaId = searchParams.get('p');

  if (
    kampanyeId &&
    penerimaId &&
    z.string().uuid().safeParse(kampanyeId).success &&
    z.string().uuid().safeParse(penerimaId).success
  ) {
    try {
      const upd = await query(
        `UPDATE kampanye_penerima
         SET dibuka_pada = COALESCE(dibuka_pada, NOW()),
             jumlah_dibuka = jumlah_dibuka + 1
         WHERE penerima_id = $1 AND kampanye_id = $2
         RETURNING jumlah_dibuka`,
        [penerimaId, kampanyeId]
      );
      if (upd.rows[0]?.jumlah_dibuka === 1) {
        await query(
          `UPDATE kampanye SET total_dibuka = total_dibuka + 1 WHERE kampanye_id = $1`,
          [kampanyeId]
        );
      }
    } catch (err) {
      console.error('Open track error:', err);
    }
  }

  return new NextResponse(PIXEL_GIF, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    },
  });
}
