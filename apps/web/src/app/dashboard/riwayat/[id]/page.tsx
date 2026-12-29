'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, Input } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface KampanyeDetail {
  kampanye_id: string;
  nama: string;
  status: string;
  pengirim_email: string | null;
  template_nama: string | null;
  dokumen_nama: string | null;
  pakai_dokumen: boolean;
  cara_kirim_dokumen: string | null;
  jeda_detik: number | null;
  kuota_harian: number | null;
  pengirim_terpakai_hari_ini: number;
  mulai_pada: string | null;
  total_penerima: number;
  total_terkirim: number;
  total_gagal: number;
  total_dibuka: number;
  total_diklik: number;
}

interface PenerimaItem {
  penerima_id: string;
  nama: string;
  email: string;
  status: string;
  alasan_status: string | null;
  terkirim_pada: string | null;
  updated_at: string;
  jumlah_dibuka: number;
  jumlah_diklik: number;
}

export default function DetailKampanyePage() {
  const params = useParams<{ id: string }>();
  const { user } = useDashboard();
  const canManage = cekIzin(user.peran, 'kirim', 'kelola');

  const [kampanye, setKampanye] = useState<KampanyeDetail | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [penerima, setPenerima] = useState<PenerimaItem[]>([]);
  const [filter, setFilter] = useState('semua');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [fixTarget, setFixTarget] = useState<PenerimaItem | null>(null);
  const [fixEmail, setFixEmail] = useState('');

  async function loadDetail(nextFilter = filter) {
    const res = await fetch(`/api/kampanye/${params.id}?status=${nextFilter}`);
    if (res.ok) {
      const d = await res.json();
      setKampanye(d.kampanye);
      setCounts(d.counts || {});
      setPenerima(d.penerima || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadDetail(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id, filter]);

  async function runAction(payload: Record<string, unknown>, successMsg: string) {
    setBusy(true);
    setNotice('');
    try {
      const res = await fetch(`/api/kampanye/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setNotice(successMsg);
        await loadDetail(filter);
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-stone-500">Memuat detail kampanye...</div>;
  }
  if (!kampanye) {
    return <div className="text-sm text-red-600">Kampanye tidak ditemukan.</div>;
  }

  const total = Math.max(1, counts.semua || kampanye.total_penerima);
  const terkirim = counts.terkirim ?? kampanye.total_terkirim;
  const gagal = counts.gagal ?? kampanye.total_gagal;
  const menunggu = counts.menunggu ?? Math.max(0, total - terkirim - gagal);
  const pct = Math.min(100, Math.round((terkirim / total) * 100));
  const pctGagal = Math.min(100 - pct, Math.round((gagal / total) * 100));
  const sisaKuota = Math.max(
    0,
    (kampanye.kuota_harian || 500) - (kampanye.pengirim_terpakai_hari_ini || 0)
  );

  return (
    <div className="max-w-6xl space-y-6">
      {/* Header & Breadcrumb */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs text-stone-500 mb-1">
            <Link href="/dashboard/riwayat" className="hover:underline">
              Riwayat
            </Link>{' '}
            / Detail kampanye
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-stone-900">{kampanye.nama}</h1>
            <span className="rounded-full bg-stone-100 px-3 py-0.5 text-xs font-medium text-stone-700 capitalize">
              {kampanye.status}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && kampanye.status === 'berjalan' && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => runAction({ action: 'pause' }, 'Kampanye dijeda.')}
              className="rounded-xl border-[#e6e4dd]"
            >
              Jeda
            </Button>
          )}
          {canManage && (kampanye.status === 'dijeda' || (menunggu > 0 && kampanye.status === 'berjalan')) && (
            <Button
              disabled={busy}
              onClick={() => runAction({ action: 'resume' }, 'Pengiriman dilanjutkan.')}
              className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
            >
              {kampanye.status === 'dijeda' ? 'Lanjutkan kirim' : 'Kirim batch berikutnya'}
            </Button>
          )}
          {canManage && !['selesai', 'dibatalkan'].includes(kampanye.status) && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => runAction({ action: 'cancel' }, 'Kampanye dibatalkan.')}
              className="rounded-xl border-red-200 text-red-700 hover:bg-red-50"
            >
              Batalkan kampanye
            </Button>
          )}
          <a
            href={`/api/kampanye/${kampanye.kampanye_id}?export=csv`}
            className="inline-flex items-center rounded-xl border border-[#e6e4dd] bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            Unduh hasil (CSV)
          </a>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* Progres & Pengaturan */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">Progres pengiriman</h2>
            <span className="text-2xl font-bold text-stone-900">{pct}%</span>
          </div>

          <div className="h-3 w-full rounded-full bg-stone-100 overflow-hidden flex">
            <div className="h-full bg-[#0f766e]" style={{ width: `${pct}%` }} />
            <div className="h-full bg-red-500" style={{ width: `${pctGagal}%` }} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 pt-1">
            <div>
              <div className="text-xs text-stone-500">● Terkirim</div>
              <div className="text-2xl font-bold text-stone-900">{terkirim}</div>
            </div>
            <div>
              <div className="text-xs text-red-600">● Gagal</div>
              <div className="text-2xl font-bold text-red-600">{gagal}</div>
            </div>
            <div>
              <div className="text-xs text-stone-500">● Menunggu</div>
              <div className="text-2xl font-bold text-stone-900">{menunggu}</div>
            </div>
            <div>
              <div className="text-xs text-stone-500">Dibuka</div>
              <div className="text-2xl font-bold text-[#0f766e]">{counts.dibuka ?? kampanye.total_dibuka}</div>
            </div>
            <div>
              <div className="text-xs text-stone-500">Klik tautan</div>
              <div className="text-2xl font-bold text-[#0f766e]">{counts.diklik ?? kampanye.total_diklik}</div>
            </div>
          </div>

          {menunggu > 0 && (
            <p className="text-xs text-stone-500 leading-relaxed pt-1">
              Kuota pengirim hari ini tersisa {sisaKuota.toLocaleString('id-ID')} email. Jika melebihi kuota, sisa penerima dilanjutkan keesokan hari.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-3 text-sm">
          <h2 className="text-base font-semibold text-stone-900 mb-2">Pengaturan kampanye</h2>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Pengirim</span>
            <span className="font-medium text-stone-900 text-right">{kampanye.pengirim_email || '-'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Template email</span>
            <span className="font-medium text-stone-900 text-right">{kampanye.template_nama || 'Tulis manual'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Dokumen</span>
            <span className="font-medium text-stone-900 text-right">
              {kampanye.pakai_dokumen && kampanye.dokumen_nama ? kampanye.dokumen_nama : 'Tanpa dokumen'}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Kecepatan</span>
            <span className="font-medium text-stone-900">1 email per {kampanye.jeda_detik || 3} detik</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-stone-500">Mulai</span>
            <span className="font-medium text-stone-900">
              {kampanye.mulai_pada
                ? new Date(kampanye.mulai_pada).toLocaleString('id-ID')
                : 'Belum dimulai'}
            </span>
          </div>
        </div>
      </div>

      {/* Daftar Penerima */}
      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-stone-900 mr-2">Penerima</h2>
            {[
              { key: 'semua', label: 'Semua' },
              { key: 'terkirim', label: 'Terkirim' },
              { key: 'gagal', label: 'Gagal' },
              { key: 'menunggu', label: 'Menunggu' },
            ].map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    active
                      ? 'bg-stone-900 text-white'
                      : 'border border-[#e6e4dd] text-stone-700 hover:bg-stone-50'
                  }`}
                >
                  {tab.label} {counts[tab.key] ?? 0}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            {gagal > 0 && (
              <>
                <a
                  href={`/api/kampanye/${kampanye.kampanye_id}?export=failed_csv`}
                  className="text-xs font-medium text-[#0f766e] underline"
                >
                  Unduh daftar yang gagal
                </a>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      runAction({ action: 'retry_all_failed' }, 'Mengirim ulang semua penerima yang gagal.')
                    }
                    className="rounded-lg bg-[#0f766e] text-white text-xs h-8"
                  >
                    Kirim ulang semua yang gagal
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#eceae4] text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <th className="pb-2.5">Nama</th>
                <th className="pb-2.5">Email</th>
                <th className="pb-2.5">Status</th>
                <th className="pb-2.5">Waktu</th>
                <th className="pb-2.5">Keterangan</th>
                <th className="pb-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1efe9]">
              {penerima.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-stone-500">
                    Tidak ada penerima pada kategori ini.
                  </td>
                </tr>
              ) : (
                penerima.map((p) => (
                  <tr key={p.penerima_id}>
                    <td className="py-3 font-medium text-stone-900 pr-3">{p.nama}</td>
                    <td className="py-3 text-xs text-stone-600 pr-3">{p.email}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          p.status === 'terkirim'
                            ? 'bg-emerald-50 text-emerald-700'
                            : p.status === 'gagal'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {p.status === 'terkirim'
                          ? 'Terkirim'
                          : p.status === 'gagal'
                          ? 'Gagal'
                          : 'Menunggu'}
                      </span>
                    </td>
                    <td className="py-3 text-xs text-stone-500 pr-3">
                      {p.terkirim_pada
                        ? new Date(p.terkirim_pada).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </td>
                    <td className="py-3 text-xs text-stone-600 pr-3">
                      {p.alasan_status ||
                        (p.jumlah_dibuka > 0
                          ? `Dibuka ${p.jumlah_dibuka}x${p.jumlah_diklik > 0 ? `, diklik ${p.jumlah_diklik}x` : ''}`
                          : p.status === 'terkirim'
                          ? 'Terkirim ke server tujuan'
                          : 'Dalam antrean')}
                    </td>
                    <td className="py-3 text-right space-x-1.5">
                      {canManage && p.status === 'gagal' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setFixTarget(p);
                              setFixEmail(p.email);
                            }}
                            className="rounded-lg border border-[#e6e4dd] px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                          >
                            Perbaiki
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              runAction(
                                { action: 'retry_one', penerima_id: p.penerima_id },
                                `Mengirim ulang ke ${p.email}.`
                              )
                            }
                            className="rounded-lg border border-[#e6e4dd] px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                          >
                            Kirim ulang
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Perbaiki Email Penerima */}
      {fixTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-[#e6e4dd]">
            <h3 className="text-base font-bold text-stone-900 mb-1">Perbaiki alamat email</h3>
            <p className="text-xs text-stone-500 mb-4">
              Ubah email untuk {fixTarget.nama}, lalu sistem langsung mengirim ulang.
            </p>
            <Input
              type="email"
              value={fixEmail}
              onChange={(e) => setFixEmail(e.target.value)}
              className="mb-4"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setFixTarget(null)}>
                Batal
              </Button>
              <Button
                className="bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                onClick={async () => {
                  const t = fixTarget;
                  setFixTarget(null);
                  await runAction(
                    { action: 'fix_recipient_email', penerima_id: t.penerima_id, email_baru: fixEmail },
                    `Alamat diperbarui dan dikirim ulang ke ${fixEmail}.`
                  );
                }}
              >
                Simpan & kirim ulang
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
