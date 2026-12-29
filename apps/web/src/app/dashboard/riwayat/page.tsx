'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Search, Plus } from 'lucide-react';
import { Input } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface KampanyeRow {
  kampanye_id: string;
  nama: string;
  status: string;
  pakai_dokumen: boolean;
  cara_kirim_dokumen: string | null;
  dokumen_nama: string | null;
  total_penerima: number;
  total_terkirim: number;
  total_gagal: number;
  total_dibuka: number;
  total_diklik: number;
  created_at: string;
  pengirim_email: string | null;
}

const TABS = [
  { key: 'semua', label: 'Semua' },
  { key: 'berjalan', label: 'Berjalan' },
  { key: 'terjadwal', label: 'Terjadwal' },
  { key: 'dijeda', label: 'Dijeda' },
  { key: 'selesai', label: 'Selesai' },
  { key: 'draf', label: 'Draf' },
];

function badgeStatus(status: string) {
  switch (status) {
    case 'berjalan':
      return { label: 'Berjalan', cls: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' };
    case 'terjadwal':
      return { label: 'Terjadwal', cls: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' };
    case 'dijeda':
      return { label: 'Dijeda', cls: 'bg-stone-100 text-stone-700', dot: 'bg-stone-500' };
    case 'selesai':
      return { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' };
    case 'dibatalkan':
      return { label: 'Dibatalkan', cls: 'bg-red-50 text-red-700', dot: 'bg-red-500' };
    default:
      return { label: 'Draf', cls: 'bg-stone-100 text-stone-600', dot: 'bg-stone-400' };
  }
}

export default function RiwayatPage() {
  const { user } = useDashboard();
  const canSend = cekIzin(user.peran, 'kirim', 'kelola');

  const [items, setItems] = useState<KampanyeRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('semua');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const pageSize = 8;

  async function loadData() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status });
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/kampanye?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setItems(d.kampanye || []);
        setCounts(d.counts || {});
        setPage(1);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const slice = items.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Riwayat kampanye</h1>
          <p className="text-sm text-stone-500">
            Semua email yang pernah dan sedang dikirim oleh organisasi Anda.
          </p>
        </div>

        {canSend && (
          <Link
            href="/dashboard/kirim"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white px-4 py-2.5 text-sm font-medium"
          >
            <Plus className="h-4 w-4" />
            <span>Kirim email baru</span>
          </Link>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => {
            const active = status === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setStatus(t.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-stone-900 text-white'
                    : 'bg-white border border-[#e6e4dd] text-stone-700 hover:bg-stone-50'
                }`}
              >
                {t.label}{' '}
                <span className={active ? 'text-stone-300' : 'text-stone-400'}>
                  {counts[t.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadData()}
            placeholder="Cari nama kampanye"
            className="pl-9 rounded-xl border-[#e6e4dd] bg-white"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
        {loading ? (
          <p className="text-sm text-stone-500">Memuat riwayat kampanye...</p>
        ) : slice.length === 0 ? (
          <p className="text-sm text-stone-500 py-8 text-center">
            Belum ada kampanye pada filter ini.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#eceae4] text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    <th className="pb-2.5">Kampanye</th>
                    <th className="pb-2.5">Dibuat</th>
                    <th className="pb-2.5">Pengirim</th>
                    <th className="pb-2.5">Terkirim</th>
                    <th className="pb-2.5">Gagal</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1efe9]">
                  {slice.map((k) => {
                    const pill = badgeStatus(k.status);
                    return (
                      <tr key={k.kampanye_id}>
                        <td className="py-3.5 pr-3">
                          <div className="font-semibold text-stone-900">{k.nama}</div>
                          <div className="text-xs text-stone-500">
                            {k.pakai_dokumen && k.dokumen_nama
                              ? `Dengan ${k.dokumen_nama} (${k.cara_kirim_dokumen === 'tautan' ? 'tautan' : 'PDF'})`
                              : 'Tanpa lampiran'}
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs text-stone-600">
                          {new Date(k.created_at).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 pr-3 text-xs text-stone-700">
                          {k.pengirim_email || '-'}
                        </td>
                        <td className="py-3.5 pr-3">
                          <div className="text-stone-900 font-medium">
                            {k.total_terkirim.toLocaleString('id-ID')} / {k.total_penerima.toLocaleString('id-ID')}
                          </div>
                          {(k.total_dibuka > 0 || k.total_diklik > 0) && (
                            <div className="text-[11px] text-stone-500">
                              {k.total_dibuka} dibuka · {k.total_diklik} diklik
                            </div>
                          )}
                        </td>
                        <td className={`py-3.5 pr-3 font-medium ${k.total_gagal > 0 ? 'text-red-600' : 'text-stone-500'}`}>
                          {k.total_gagal}
                        </td>
                        <td className="py-3.5 pr-3">
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${pill.cls}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
                            {pill.label}
                          </span>
                        </td>
                        <td className="py-3.5 text-right">
                          <Link
                            href={
                              k.status === 'draf'
                                ? `/dashboard/kirim?kampanye=${k.kampanye_id}`
                                : `/dashboard/riwayat/${k.kampanye_id}`
                            }
                            className="inline-block rounded-lg border border-[#e6e4dd] px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                          >
                            {k.status === 'draf' ? 'Lanjutkan' : 'Detail'}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-4 mt-2 border-t border-[#f1efe9] text-xs text-stone-500">
              <span>
                Menampilkan {(page - 1) * pageSize + 1} sampai{' '}
                {Math.min(page * pageSize, items.length)} dari {items.length} kampanye
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-[#e6e4dd] px-3 py-1.5 disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-[#e6e4dd] px-3 py-1.5 disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
