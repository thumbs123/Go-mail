import { NextRequest, NextResponse } from 'next/server';
import { query, withRls } from '@/lib/db';
import { dispatchCampaignBatch } from '@/lib/campaign-runner';
import { requireFitur } from '@/lib/auth-guard';

export async function POST(request: NextRequest) {
  const cronSecret = request.headers.get('x-cron-secret');
  const expectedSecret = process.env.CRON_SECRET || '';
  const isCron = Boolean(expectedSecret && cronSecret === expectedSecret);

  if (!isCron) {
    const guard = await requireFitur('kirim', 'kelola');
    if (guard instanceof NextResponse) return guard;
  }

  const dueRes = await query(
    `SELECT kampanye_id, organisasi_id
     FROM kampanye
     WHERE status = 'terjadwal' AND dijadwalkan_pada <= NOW() AND deleted_at IS NULL
     ORDER BY dijadwalkan_pada ASC
     LIMIT 20`
  );

  const results = [];
  for (const row of dueRes.rows) {
    const res = await withRls(row.organisasi_id, undefined, (client) =>
      dispatchCampaignBatch(client, {
        kampanyeId: row.kampanye_id,
        organisasiId: row.organisasi_id,
      })
    );
    results.push({ kampanye_id: row.kampanye_id, ...res });
  }

  return NextResponse.json({ diproses: results.length, hasil: results });
}
