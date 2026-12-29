'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Send,
  AlertCircle,
  Award,
  ShieldCheck,
  AlertTriangle,
  PauseCircle,
  Plus,
} from 'lucide-react';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface BerandaData {
  organisasi: {
    nama: string;
    domain_utama: string | null;
    spf_valid: boolean;
    dkim_valid: boolean;
    dmarc_valid: boolean;
  };
  kpi: {
    email_terkirim: number;
    tren_persen: number;
    email_gagal: number;
    email_dibuka: number;
    email_diklik: number;
    dokumen_terbit: number;
    kampanye_dokumen: number;
    dokumen_diverifikasi: number;
  };
  grafik_harian: { tanggal: string; terkirim: number; dibuka: number }[];
  pengirim: {
    pengirim_id: string;
    email: string;
    nama_tampil: string;
    jenis: string;
    status: string;
    kuota_harian: number;
    terpakai_hari_ini: number;
  }[];
  kampanye_terbaru: {
    kampanye_id: string;
    nama: string;
    status: string;
    total_penerima: number;
    total_terkirim: number;
    dijadwalkan_pada: string | null;
    pengirim_email: string | null;
  }[];
  perhatian: { jenis: string; pesan: string; tautan: string; labelAksi: string }[];
}

function sapaanWaktu(): string {
  const jam = new Date().getHours();
  if (jam < 11) return 'Selamat pagi';
  if (jam < 15) return 'Selamat siang';
  if (jam < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function statusPill(status: string) {
  switch (status) {
    case 'berjalan':
      return { label: 'Berjalan', cls: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' };
    case 'selesai':
      return { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' };
    case 'terjadwal':
      return { label: 'Terjadwal', cls: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' };
    case 'dijeda':
      return { label: 'Dijeda', cls: 'bg-stone-100 text-stone-700', dot: 'bg-stone-500' };
    default:
      return { label: 'Draf', cls: 'bg-stone-100 text-stone-600', dot: 'bg-stone-400' };
  }
}

export default function BerandaPage() {
  const { user } = useDashboard();
  const router = useRouter();
  const [data, setData] = useState<BerandaData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user.is_admin_pusat) {
      router.replace('/dashboard/admin-pusat');
      return;
    }
    fetch('/api/beranda')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [user.is_admin_pusat, router]);

  async function togglePause(kampanyeId: string, action: 'pause' | 'resume') {
    await fetch(`/api/kampanye/${kampanyeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const res = await fetch('/api/beranda');
    if (res.ok) setData(await res.json());
  }

  if (loading || !data) {
    return <div className="text-sm text-stone-500">Memuat ringkasan organisasi...</div>;
  }

  const maxDaily = Math.max(1, ...data.grafik_harian.map((g) => g.terkirim));
  const totalMail = data.kpi.email_terkirim + data.kpi.email_gagal;
  const gagalPersen = totalMail > 0 ? ((data.kpi.email_gagal / totalMail) * 100).toFixed(1) : '0';

  const chartW = 540;
  const chartH = 150;
  const pts = data.grafik_harian.map((g, idx) => {
    const x =
      data.grafik_harian.length > 1
        ? (idx / (data.grafik_harian.length - 1)) * chartW
        : chartW / 2;
    const y = chartH - (g.terkirim / maxDaily) * (chartH - 20) - 8;
    return { x, y, val: g.terkirim, tgl: g.tanggal };
  });
  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = pts.length
    ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${chartH} L ${pts[0].x.toFixed(1)} ${chartH} Z`
    : '';

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">
            {sapaanWaktu()}, {user.nama.split(' ')[0]}
          </h1>
          <p className="text-sm text-stone-500">
            Ringkasan 30 hari terakhir untuk {data.organisasi?.nama || user.organisasi_nama}.
          </p>
        </div>

        {cekIzin(user.peran, 'kirim', 'kelola') && (
          <Link
            href="/dashboard/kirim"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white px-4 py-2.5 text-sm font-medium shadow-sm"
          >
            <Plus className="h-4 w-4" />
            <span>Kirim email baru</span>
          </Link>
        )}
      </div>

      {/* 4 Kartu KPI Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-stone-500 mb-2">
            <span className="h-7 w-7 rounded-lg bg-[#e6f4f1] text-[#0f766e] flex items-center justify-center">
              <Send className="h-3.5 w-3.5" />
            </span>
            <span>Email terkirim</span>
          </div>
          <div className="text-3xl font-bold text-stone-900">
            {data.kpi.email_terkirim.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs font-medium text-[#0f766e]">
            {data.kpi.tren_persen >= 0 ? `Naik ${data.kpi.tren_persen}%` : `Turun ${Math.abs(data.kpi.tren_persen)}%`} · {data.kpi.email_dibuka} dibuka · {data.kpi.email_diklik} diklik
          </div>
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-stone-500 mb-2">
            <span className="h-7 w-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
              <AlertCircle className="h-3.5 w-3.5" />
            </span>
            <span>Gagal terkirim</span>
          </div>
          <div className="text-3xl font-bold text-stone-900">
            {data.kpi.email_gagal.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            {gagalPersen}% dari total.{' '}
            <Link href="/dashboard/riwayat" className="text-[#0f766e] underline">
              Lihat penyebab
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-stone-500 mb-2">
            <span className="h-7 w-7 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <Award className="h-3.5 w-3.5" />
            </span>
            <span>Dokumen terbit</span>
          </div>
          <div className="text-3xl font-bold text-stone-900">
            {data.kpi.dokumen_terbit.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-stone-500">
            Dari {data.kpi.kampanye_dokumen} kampanye
          </div>
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center gap-2 text-sm text-stone-500 mb-2">
            <span className="h-7 w-7 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
            <span>Dokumen diverifikasi</span>
          </div>
          <div className="text-3xl font-bold text-stone-900">
            {data.kpi.dokumen_diverifikasi.toLocaleString('id-ID')}
          </div>
          <div className="mt-1 text-xs text-stone-500">Dibuka lewat kode QR</div>
        </div>
      </div>

      {/* Baris Tengah: Grafik 30 Hari & Kuota Pengirim Hari Ini */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-stone-900">Email terkirim per hari</h2>
            <span className="text-xs text-stone-500">30 hari terakhir</span>
          </div>
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-44 overflow-visible">
            <line x1="0" y1={chartH * 0.33} x2={chartW} y2={chartH * 0.33} stroke="#eceae4" strokeDasharray="3 3" />
            <line x1="0" y1={chartH * 0.66} x2={chartW} y2={chartH * 0.66} stroke="#eceae4" strokeDasharray="3 3" />
            <line x1="0" y1={chartH} x2={chartW} y2={chartH} stroke="#e6e4dd" />
            {areaPath && <path d={areaPath} fill="#0f766e" fillOpacity="0.12" />}
            {linePath && <path d={linePath} fill="none" stroke="#0f766e" strokeWidth="2.5" />}
            {pts.length > 0 && (
              <circle
                cx={pts[pts.length - 1].x}
                cy={pts[pts.length - 1].y}
                r="4"
                fill="#0f766e"
              />
            )}
          </svg>
          <div className="flex justify-between text-[11px] text-stone-400 mt-1">
            <span>{data.grafik_harian[0]?.tanggal?.slice(0, 10)}</span>
            <span>Hari ini</span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-stone-900">Kuota pengirim hari ini</h2>
            <Link href="/dashboard/pengirim" className="text-xs font-medium text-[#0f766e] underline">
              Kelola
            </Link>
          </div>
          <div className="space-y-4">
            {data.pengirim.length === 0 ? (
              <p className="text-sm text-stone-500">Belum ada pengirim terdaftar.</p>
            ) : (
              data.pengirim.slice(0, 4).map((p) => {
                const pct = p.kuota_harian > 0 ? Math.min(100, Math.round((p.terpakai_hari_ini / p.kuota_harian) * 100)) : 0;
                const nearFull = pct >= 85;
                const sisa = Math.max(0, p.kuota_harian - p.terpakai_hari_ini);
                return (
                  <div key={p.pengirim_id}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-stone-800 truncate max-w-[170px]">{p.email}</span>
                      <span className={nearFull ? 'font-semibold text-amber-700' : 'text-stone-600'}>
                        {p.terpakai_hari_ini.toLocaleString('id-ID')} / {p.kuota_harian.toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${nearFull ? 'bg-amber-600' : 'bg-[#0f766e]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className={`text-[11px] mt-1 ${nearFull ? 'text-amber-700' : 'text-stone-400'}`}>
                      {p.status === 'aktif' ? `Sisa ${sisa.toLocaleString('id-ID')}` : 'Belum diverifikasi'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Baris Bawah: Kampanye Terbaru & Perlu Perhatian */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-stone-900">Kampanye terbaru</h2>
            <Link href="/dashboard/riwayat" className="text-xs font-medium text-[#0f766e] underline">
              Lihat semua riwayat
            </Link>
          </div>
          {data.kampanye_terbaru.length === 0 ? (
            <p className="text-sm text-stone-500 py-6 text-center">
              Belum ada kampanye. Klik &ldquo;Kirim email baru&rdquo; untuk memulai.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#eceae4] text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    <th className="pb-2.5">Kampanye</th>
                    <th className="pb-2.5">Progres</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5">Pengirim</th>
                    <th className="pb-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1efe9]">
                  {data.kampanye_terbaru.map((k) => {
                    const pill = statusPill(k.status);
                    const pct =
                      k.total_penerima > 0
                        ? Math.min(100, Math.round((k.total_terkirim / k.total_penerima) * 100))
                        : 0;
                    return (
                      <tr key={k.kampanye_id}>
                        <td className="py-3 font-medium text-stone-900 pr-3">{k.nama}</td>
                        <td className="py-3 pr-3 min-w-[130px]">
                          <div className="text-xs text-stone-600 mb-1">
                            {k.total_terkirim} dari {k.total_penerima}
                          </div>
                          <div className="h-1.5 w-28 rounded-full bg-stone-100 overflow-hidden">
                            <div className="h-full bg-[#0f766e]" style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td className="py-3 pr-3">
                          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${pill.cls}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
                            {pill.label}
                          </span>
                        </td>
                        <td className="py-3 pr-3 text-xs text-stone-500">
                          {k.pengirim_email ? k.pengirim_email.split('@')[0] + '@' : '-'}
                        </td>
                        <td className="py-3 text-right">
                          {k.status === 'berjalan' ? (
                            <button
                              type="button"
                              onClick={() => togglePause(k.kampanye_id, 'pause')}
                              className="rounded-lg border border-[#e6e4dd] px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              Jeda
                            </button>
                          ) : k.status === 'dijeda' ? (
                            <button
                              type="button"
                              onClick={() => togglePause(k.kampanye_id, 'resume')}
                              className="rounded-lg border border-[#e6e4dd] px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              Lanjutkan
                            </button>
                          ) : (
                            <Link
                              href={
                                k.status === 'draf'
                                  ? `/dashboard/kirim?kampanye=${k.kampanye_id}`
                                  : `/dashboard/riwayat/${k.kampanye_id}`
                              }
                              className="inline-block rounded-lg border border-[#e6e4dd] px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                            >
                              {k.status === 'draf' ? 'Ubah' : 'Lihat'}
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
          <h2 className="text-base font-semibold text-stone-900 mb-4">Perlu perhatian</h2>
          {data.perhatian.length === 0 ? (
            <p className="text-sm text-stone-500">Semua pengirim dan kampanye berjalan normal.</p>
          ) : (
            <div className="space-y-3.5">
              {data.perhatian.map((item, i) => (
                <div key={i} className="flex items-start gap-3">
                  <div className="h-7 w-7 shrink-0 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mt-0.5">
                    {item.jenis === 'kampanye' ? (
                      <PauseCircle className="h-4 w-4" />
                    ) : (
                      <AlertTriangle className="h-4 w-4" />
                    )}
                  </div>
                  <div className="text-xs leading-relaxed text-stone-700">
                    {item.pesan}{' '}
                    <Link href={item.tautan} className="font-medium text-[#0f766e] underline">
                      {item.labelAksi}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
