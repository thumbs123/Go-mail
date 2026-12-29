'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { Button, Input } from '@/components/ui';

interface AcaraInfo {
  acara_id: string;
  organisasi_id: string;
  nama: string;
  lokasi: string | null;
  jumlah_hadir: number;
  status: string;
}

interface ScanResult {
  status: 'success' | 'duplicate' | 'closed' | 'error';
  pesan: string;
  kehadiran?: {
    kehadiran_id: string;
    nama_peserta: string;
    kode_peserta: string;
    dipindai_pada: string;
  };
  total_hadir?: number;
}

export default function AbsensiPindaiPage() {
  const params = useParams<{ token: string }>();
  const [acara, setAcara] = useState<AcaraInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [showManual, setShowManual] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    async function loadAcara() {
      setLoading(true);
      try {
        const res = await fetch(`/api/absensi/${params.token}`);
        if (res.ok) {
          const data = await res.json();
          setAcara(data.acara);
        } else {
          setResult({ status: 'error', pesan: 'Token pindai tidak valid atau acara sudah ditutup' });
        }
      } finally {
        setLoading(false);
      }
    }
    loadAcara();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [params.token]);

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setScanning(true);
    } catch {
      setResult({
        status: 'error',
        pesan: 'Tidak bisa mengakses kamera. Pastikan izin kamera diberikan.',
      });
    }
  }

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }

  async function recordAttendance(kodePeserta: string) {
    setResult(null);
    try {
      const res = await fetch(`/api/absensi/${params.token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kode_peserta: kodePeserta }),
      });
      const data = await res.json();

      if (res.ok) {
        setResult({
          status: data.status,
          pesan: data.pesan,
          kehadiran: data.kehadiran,
          total_hadir: data.total_hadir,
        });
        if (acara && data.total_hadir) {
          setAcara({ ...acara, jumlah_hadir: data.total_hadir });
        }
      } else {
        setResult({
          status: data.status || 'error',
          pesan: data.error || data.pesan || 'Gagal mencatat kehadiran',
        });
      }
    } catch {
      setResult({ status: 'error', pesan: 'Koneksi gagal. Coba lagi.' });
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    await recordAttendance(code);
    setManualCode('');
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#1e293b] text-white px-4">
        <div className="text-sm">Memuat acara...</div>
      </main>
    );
  }

  if (!acara) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#1e293b] text-white px-4">
        <div className="text-center space-y-2">
          <p className="text-base font-medium">Acara tidak ditemukan</p>
          <p className="text-xs text-slate-400">
            Token pindai tidak valid atau acara sudah ditutup.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#1e293b] text-white px-4 py-6">
      <div className="max-w-md mx-auto space-y-4">
        {/* Header */}
        <header className="text-center space-y-1.5 pb-4 border-b border-slate-700">
          <div className="text-xs text-slate-400">Absensi acara</div>
          <h1 className="text-xl font-bold">{acara.nama}</h1>
          {acara.lokasi && <p className="text-sm text-slate-300">{acara.lokasi}</p>}
        </header>

        {/* Kamera QR scanner */}
        {!scanning && !result && (
          <div className="rounded-2xl border-2 border-dashed border-slate-600 bg-slate-800/50 p-8 text-center space-y-4">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#0f766e] mx-auto">
              <svg
                className="h-8 w-8 text-white"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"
                />
              </svg>
            </div>
            <p className="text-sm text-slate-300">
              Arahkan kamera ke kode QR peserta untuk mencatat kehadiran
            </p>
            <Button type="button" onClick={startCamera} className="w-full">
              Buka kamera
            </Button>
            <button
              type="button"
              onClick={() => setShowManual(true)}
              className="w-full text-xs text-slate-400 hover:text-white underline"
            >
              Masukkan kode secara manual
            </button>
          </div>
        )}

        {scanning && (
          <div className="rounded-2xl overflow-hidden bg-slate-900 border-2 border-[#0f766e]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className="w-full aspect-square object-cover"
            />
            <div className="p-4 space-y-2">
              <p className="text-xs text-center text-slate-300">
                Arahkan kamera ke kode QR peserta
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={stopCamera}
                  className="flex-1"
                >
                  Tutup kamera
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    stopCamera();
                    setShowManual(true);
                  }}
                  className="flex-1"
                >
                  Masukkan manual
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Manual input */}
        {showManual && !result && (
          <div className="rounded-2xl border border-slate-700 bg-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-semibold">Masukkan kode peserta</h3>
            <form onSubmit={handleManualSubmit} className="space-y-3">
              <Input
                placeholder="Kode QR atau nomor sertifikat"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                className="bg-slate-900 border-slate-600 text-white"
                required
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowManual(false);
                    setManualCode('');
                  }}
                  className="flex-1"
                >
                  Batal
                </Button>
                <Button type="submit" className="flex-1">
                  Catat hadir
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Result card */}
        {result && (
          <div
            className={`rounded-2xl border-2 p-6 text-center space-y-3 ${
              result.status === 'success'
                ? 'border-emerald-500 bg-emerald-950/50'
                : result.status === 'duplicate'
                  ? 'border-amber-500 bg-amber-950/50'
                  : 'border-red-500 bg-red-950/50'
            }`}
          >
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-white/10 mx-auto">
              {result.status === 'success' ? (
                <CheckCircle2 className="h-9 w-9 text-emerald-400" />
              ) : (
                <XCircle className="h-9 w-9 text-amber-400" />
              )}
            </div>
            <div>
              <h3
                className={`text-lg font-bold ${
                  result.status === 'success'
                    ? 'text-emerald-300'
                    : result.status === 'duplicate'
                      ? 'text-amber-300'
                      : 'text-red-300'
                }`}
              >
                {result.status === 'success'
                  ? 'Hadir dicatat'
                  : result.status === 'duplicate'
                    ? 'Sudah hadir, ditolak'
                    : 'Gagal'}
              </h3>
              <p className="mt-1.5 text-sm text-slate-300">{result.pesan}</p>
            </div>
            {result.kehadiran && (
              <div className="mt-3 text-xs text-slate-400">
                <div className="font-semibold text-white">{result.kehadiran.nama_peserta}</div>
                <div className="mt-0.5">{result.kehadiran.kode_peserta}</div>
              </div>
            )}
            <Button
              type="button"
              onClick={() => {
                setResult(null);
                setShowManual(false);
              }}
              className="w-full mt-4"
            >
              Pindai berikutnya
            </Button>
          </div>
        )}

        {/* Kehadiran counter */}
        <div className="rounded-2xl border border-slate-700 bg-slate-800 p-5 text-center">
          <div className="text-xs text-slate-400 mb-1">Kehadiran</div>
          <div className="text-3xl font-bold text-white">{acara.jumlah_hadir}</div>
          <div className="text-xs text-slate-400 mt-1">peserta hadir dicatat</div>
        </div>
      </div>
    </main>
  );
}
