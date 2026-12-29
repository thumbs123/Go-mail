'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, MapPin, Plus, QrCode, Users, X, ExternalLink } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface AcaraRow {
  acara_id: string;
  kampanye_id: string | null;
  kampanye_nama: string | null;
  nama: string;
  lokasi: string | null;
  mulai_pada: string | null;
  selesai_pada: string | null;
  token_pindai: string;
  status: 'aktif' | 'selesai';
  jumlah_hadir: number;
  created_at: string;
}

function formatTanggal(iso: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
}

export default function AbsensiPage() {
  const { user } = useDashboard();
  const router = useRouter();
  const canEdit = cekIzin(user.peran, 'absensi', 'kelola');

  const [items, setItems] = useState<AcaraRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [nama, setNama] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function loadAcara() {
    setLoading(true);
    try {
      const res = await fetch('/api/acara');
      if (res.ok) {
        const data = await res.json();
        setItems(data.acara || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAcara();
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!nama.trim()) {
      setError('Nama acara wajib diisi');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/acara', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: nama.trim(),
          lokasi: lokasi.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal membuat acara');
        return;
      }
      setShowModal(false);
      setNama('');
      setLokasi('');
      loadAcara();
    } finally {
      setCreating(false);
    }
  }

  async function handleTutup(acaraId: string, namaAcara: string) {
    if (!confirm(`Tutup acara "${namaAcara}"? Panitia tidak bisa pindai lagi setelah ditutup.`)) return;
    const res = await fetch(`/api/acara/${acaraId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'selesai' }),
    });
    if (res.ok) loadAcara();
  }

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Absensi acara</h1>
          <p className="mt-1 text-sm text-stone-600">
            Catat kehadiran peserta dengan memindai kode QR di sertifikat atau kartu peserta mereka.
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            onClick={() => {
              setNama('');
              setLokasi('');
              setError('');
              setShowModal(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Acara baru
          </Button>
        )}
      </div>

      {/* Daftar acara */}
      <section className="space-y-4">
        {loading ? (
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-8 text-center text-sm text-stone-500">
            Memuat daftar acara...
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-10 text-center space-y-2">
            <p className="text-sm font-medium text-stone-700">Belum ada acara absensi.</p>
            <p className="text-xs text-stone-500">
              Buat acara baru untuk mulai catat kehadiran peserta.
            </p>
          </div>
        ) : (
          items.map((acara) => {
            const isAktif = acara.status === 'aktif';
            const urlPindai = `${appUrl}/absensi/${acara.token_pindai}`;
            return (
              <div
                key={acara.acara_id}
                className="rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden"
              >
                <div className="px-5 py-4 border-b border-[#efede7] flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-base font-semibold text-stone-900">{acara.nama}</h3>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isAktif
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {isAktif ? 'Sedang berjalan' : 'Selesai'}
                      </span>
                    </div>
                    {acara.kampanye_nama && (
                      <div className="text-xs text-stone-500 mb-2">
                        Dari kampanye: {acara.kampanye_nama}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                      {acara.lokasi && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {acara.lokasi}
                        </span>
                      )}
                      {acara.mulai_pada && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" />
                          {formatTanggal(acara.mulai_pada)}
                          {acara.selesai_pada && ` - ${formatTanggal(acara.selesai_pada)}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => router.push(`/dashboard/absensi/${acara.acara_id}`)}
                    >
                      Lihat detail
                    </Button>
                    {canEdit && isAktif && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleTutup(acara.acara_id, acara.nama)}
                      >
                        Tutup acara
                      </Button>
                    )}
                  </div>
                </div>

                <div className="px-5 py-4 bg-[#faf9f6] grid gap-4 md:grid-cols-2">
                  {/* Kehadiran */}
                  <div className="rounded-xl border border-[#e6e4dd] bg-white p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Users className="h-4 w-4 text-[#0f766e]" />
                      <span className="text-xs font-semibold text-stone-700">Kehadiran</span>
                    </div>
                    <div className="text-2xl font-bold text-stone-900">{acara.jumlah_hadir}</div>
                    <div className="text-xs text-stone-500">peserta hadir dicatat</div>
                  </div>

                  {/* Halaman pindai panitia */}
                  <div className="rounded-xl border border-[#e6e4dd] bg-white p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <QrCode className="h-4 w-4 text-[#0f766e]" />
                      <span className="text-xs font-semibold text-stone-700">
                        Halaman pindai untuk panitia
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-stone-600">
                      Buka tautan ini di ponsel panitia. Tidak perlu masuk akun, dan tautan
                      berhenti berlaku setelah acara selesai.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={urlPindai}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e4dd] bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Lihat halaman pindai
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(urlPindai);
                          alert('Tautan disalin ke clipboard');
                        }}
                        className="rounded-lg border border-[#e6e4dd] bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Salin tautan
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Modal buat acara baru */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl bg-white border border-[#e6e4dd] shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-stone-900">Buat acara absensi baru</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nama-acara">Nama acara</Label>
              <Input
                id="nama-acara"
                placeholder="Mis. Pelatihan K3 Angkatan 3"
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lokasi-acara">Lokasi (opsional)</Label>
              <Input
                id="lokasi-acara"
                placeholder="Mis. Aula Klinik Contoh, Malang"
                value={lokasi}
                onChange={(e) => setLokasi(e.target.value)}
              />
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Membuat...' : 'Buat acara'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
