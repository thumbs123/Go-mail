'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Download, MapPin, Calendar } from 'lucide-react';
import { Button } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';

interface AcaraDetail {
  acara_id: string;
  kampanye_id: string | null;
  kampanye_nama: string | null;
  nama: string;
  lokasi: string | null;
  mulai_pada: string | null;
  selesai_pada: string | null;
  status: 'aktif' | 'selesai';
  created_at: string;
}

interface KehadiranRow {
  kehadiran_id: string;
  kode_peserta: string;
  nama_peserta: string;
  dipindai_oleh: string | null;
  dipindai_pada: string;
}

function formatTanggalWaktu(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AcaraDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useDashboard();

  const [acara, setAcara] = useState<AcaraDetail | null>(null);
  const [kehadiran, setKehadiran] = useState<KehadiranRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/acara/${params.id}`);
        if (res.ok) {
          const data = await res.json();
          setAcara(data.acara);
          setKehadiran(data.kehadiran || []);
        } else {
          router.replace('/dashboard/absensi');
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.id, router]);

  function downloadCSV() {
    if (kehadiran.length === 0) return;
    const rows = [
      ['Nama', 'Kode Peserta', 'Waktu Pindai'],
      ...kehadiran.map((k) => [
        k.nama_peserta,
        k.kode_peserta,
        formatTanggalWaktu(k.dipindai_pada),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kehadiran-${acara?.nama.replace(/[^a-z0-9]+/gi, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-stone-500">Memuat detail acara...</div>
    );
  }

  if (!acara) {
    return (
      <div className="py-20 text-center text-sm text-stone-500">Acara tidak ditemukan</div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.push('/dashboard/absensi')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e4dd] px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </button>
          <div>
            <h1 className="text-2xl font-bold text-stone-900">{acara.nama}</h1>
            <p className="text-sm text-stone-600 mt-0.5">
              {kehadiran.length} peserta hadir dicatat
            </p>
          </div>
        </div>

        {kehadiran.length > 0 && (
          <Button type="button" variant="outline" onClick={downloadCSV}>
            <Download className="h-4 w-4 mr-1.5" />
            Unduh rekap (Excel)
          </Button>
        )}
      </div>

      {/* Info acara */}
      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900">Informasi acara</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {acara.lokasi && (
            <div className="flex items-start gap-2">
              <MapPin className="h-4 w-4 text-stone-400 mt-0.5" />
              <div>
                <div className="text-xs text-stone-500">Lokasi</div>
                <div className="text-sm font-medium text-stone-900">{acara.lokasi}</div>
              </div>
            </div>
          )}
          {acara.mulai_pada && (
            <div className="flex items-start gap-2">
              <Calendar className="h-4 w-4 text-stone-400 mt-0.5" />
              <div>
                <div className="text-xs text-stone-500">Waktu</div>
                <div className="text-sm font-medium text-stone-900">
                  {formatTanggalWaktu(acara.mulai_pada)}
                  {acara.selesai_pada && ` s.d. ${formatTanggalWaktu(acara.selesai_pada)}`}
                </div>
              </div>
            </div>
          )}
          <div>
            <div className="text-xs text-stone-500">Status</div>
            <span
              className={`inline-flex mt-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                acara.status === 'aktif'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-stone-100 text-stone-600'
              }`}
            >
              {acara.status === 'aktif' ? 'Sedang berjalan' : 'Selesai'}
            </span>
          </div>
        </div>
      </div>

      {/* Tabel kehadiran */}
      <div className="rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#efede7] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-stone-900">Pindai terakhir</h2>
          <span className="text-xs text-stone-500">{kehadiran.length} entri</span>
        </div>

        {kehadiran.length === 0 ? (
          <div className="p-10 text-center space-y-1">
            <p className="text-sm font-medium text-stone-700">Belum ada peserta hadir.</p>
            <p className="text-xs text-stone-500">
              Panitia buka halaman pindai di ponsel untuk catat kehadiran.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#e6e4dd] bg-[#faf9f6] text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <th className="px-5 py-3">Nama</th>
                  <th className="px-4 py-3">Kode Peserta</th>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efede7]">
                {kehadiran.map((k) => (
                  <tr key={k.kehadiran_id} className="hover:bg-[#faf9f6]">
                    <td className="px-5 py-3.5 font-medium text-stone-900">{k.nama_peserta}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-stone-700">
                      {k.kode_peserta}
                    </td>
                    <td className="px-4 py-3.5 text-stone-700">
                      {formatTanggalWaktu(k.dipindai_pada)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                        Hadir dicatat
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
