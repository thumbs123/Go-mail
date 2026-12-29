'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, XCircle, AlertTriangle, Mail } from 'lucide-react';
import { Button } from '@/components/ui';

interface VerifikasiResult {
  status: 'sah' | 'dicabut' | 'tidak_ditemukan' | 'invalid' | 'error';
  kode?: string;
  nomor_dokumen?: string;
  nama_penerima?: string;
  nama_kegiatan?: string;
  nama_penerbit?: string;
  tanggal_terbit?: string;
  waktu_verifikasi?: string;
  jumlah_verifikasi?: number;
  pesan?: string;
  error?: string;
}

function formatTanggal(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function formatWaktu(iso: string): string {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Jakarta',
    });
  } catch {
    return iso;
  }
}

export default function VerifikasiPublikPage() {
  const params = useParams<{ kode: string }>();
  const [result, setResult] = useState<VerifikasiResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function verify() {
      setLoading(true);
      try {
        const res = await fetch(`/api/verifikasi/${params.kode}`);
        const data = await res.json();
        setResult(data);
      } catch {
        setResult({
          status: 'error',
          error: 'Gagal terhubung ke server verifikasi',
        });
      } finally {
        setLoading(false);
      }
    }
    if (params.kode) verify();
  }, [params.kode]);

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f8f7f3] px-4">
        <div className="text-sm text-stone-600">Memeriksa kode verifikasi...</div>
      </main>
    );
  }

  if (!result) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f8f7f3] px-4">
        <div className="text-sm text-stone-600">Tidak ada data</div>
      </main>
    );
  }

  const isSah = result.status === 'sah';
  const isDicabut = result.status === 'dicabut';
  const isNotFound = result.status === 'tidak_ditemukan';
  const isError = result.status === 'error' || result.status === 'invalid';

  return (
    <main className="min-h-screen bg-[#f8f7f3] px-4 py-6">
      <div className="max-w-md mx-auto space-y-4">
        {/* Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#0f766e] flex items-center justify-center">
              <Mail className="h-5 w-5 text-white" />
            </div>
            <span className="text-base font-bold text-stone-900">Gomail</span>
          </div>
          <span className="text-sm text-stone-600">Verifikasi dokumen</span>
        </header>

        {/* Status banner */}
        {isSah && (
          <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 p-8 text-center space-y-3">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 mx-auto">
              <CheckCircle2 className="h-9 w-9 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-emerald-900">Dokumen sah</h1>
            <p className="text-sm text-emerald-800 leading-relaxed">
              Dokumen ini tercatat dan berlaku di sistem penerbitnya.
            </p>
          </div>
        )}

        {isDicabut && (
          <div className="rounded-2xl bg-gradient-to-br from-red-50 to-orange-50 border border-red-200 p-8 text-center space-y-3">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-red-600 mx-auto">
              <XCircle className="h-9 w-9 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-red-900">Dokumen dicabut</h1>
            <p className="text-sm text-red-800 leading-relaxed">
              Dokumen ini pernah diterbitkan tetapi sudah dicabut oleh penerbit.
            </p>
          </div>
        )}

        {isNotFound && (
          <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-yellow-50 border border-amber-200 p-8 text-center space-y-3">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-amber-600 mx-auto">
              <AlertTriangle className="h-9 w-9 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-amber-900">Kode tidak ditemukan</h1>
            <p className="text-sm text-amber-800 leading-relaxed">
              {result.pesan || 'Kode verifikasi tidak terdaftar di sistem kami.'}
            </p>
          </div>
        )}

        {isError && (
          <div className="rounded-2xl bg-gradient-to-br from-stone-50 to-stone-100 border border-stone-300 p-8 text-center space-y-3">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-stone-600 mx-auto">
              <XCircle className="h-9 w-9 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-stone-900">Tidak dapat memverifikasi</h1>
            <p className="text-sm text-stone-700 leading-relaxed">
              {result.error || result.pesan || 'Terjadi kesalahan. Coba lagi nanti.'}
            </p>
          </div>
        )}

        {/* Detail card */}
        {(isSah || isDicabut) && result.nama_penerima && (
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-4">
            <div className="space-y-3">
              <div>
                <div className="text-xs font-medium text-stone-500 mb-1">Diberikan kepada</div>
                <div className="text-base font-bold text-stone-900">{result.nama_penerima}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-stone-500 mb-1">Kegiatan</div>
                <div className="text-base font-semibold text-stone-900">{result.nama_kegiatan}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-stone-500 mb-1">Nomor dokumen</div>
                <div className="text-sm font-mono text-stone-800">{result.nomor_dokumen}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-stone-500 mb-1">Diterbitkan oleh</div>
                <div className="text-sm font-semibold text-stone-800">{result.nama_penerbit}</div>
              </div>

              <div>
                <div className="text-xs font-medium text-stone-500 mb-1">Tanggal terbit</div>
                <div className="text-sm text-stone-800">
                  {result.tanggal_terbit ? formatTanggal(result.tanggal_terbit) : '-'}
                </div>
              </div>
            </div>

            {result.waktu_verifikasi && (
              <div className="pt-3 border-t border-[#efede7] text-xs text-stone-500 leading-relaxed">
                Data diperiksa langsung dari sistem penerbit pada{' '}
                {formatWaktu(result.waktu_verifikasi)} WIB.
              </div>
            )}
          </div>
        )}

        {/* Laporkan button */}
        {(isSah || isDicabut) && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              const subject = encodeURIComponent(
                `Laporan dokumen mencurigakan: ${result.nomor_dokumen || result.kode}`
              );
              const body = encodeURIComponent(
                `Saya ingin melaporkan dokumen dengan:\n\nNomor: ${result.nomor_dokumen}\nKode: ${result.kode}\nNama: ${result.nama_penerima}\n\nAlasan:`
              );
              window.location.href = `mailto:support@gomail.local?subject=${subject}&body=${body}`;
            }}
          >
            Laporkan dokumen mencurigakan
          </Button>
        )}
      </div>
    </main>
  );
}
