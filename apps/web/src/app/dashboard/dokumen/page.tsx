'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { FileImage, FileText, Plus, Trash2, X } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface BarcodeSummary {
  tujuan: string;
  jenis_kode: string;
}

interface DokumenRow {
  dokumen_id: string;
  nama: string;
  jenis: 'desain_bebas' | 'template_word';
  format_keluaran: 'pdf' | 'docx' | 'keduanya';
  status: 'draf' | 'siap';
  versi_aktif: number;
  jumlah_variabel: number;
  barcodes: BarcodeSummary[];
  updated_at: string;
}

function formatTanggal(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '-';
  }
}

function labelBarcode(barcodes: BarcodeSummary[]): string {
  if (!barcodes || barcodes.length === 0) return 'Tidak ada';
  const b = barcodes[0];
  if (b.tujuan === 'absensi') return 'QR absensi';
  if (b.tujuan === 'identitas') return b.jenis_kode === 'code128' ? 'Barcode identitas' : 'QR identitas';
  return 'QR verifikasi';
}

function labelHasil(fmt: string): string {
  if (fmt === 'keduanya') return 'PDF dan Word';
  if (fmt === 'docx') return 'Word';
  return 'PDF';
}

export default function DokumenDaftarPage() {
  const { user } = useDashboard();
  const router = useRouter();
  const canEdit = cekIzin(user.peran, 'dokumen', 'kelola');

  const [items, setItems] = useState<DokumenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [namaBaru, setNamaBaru] = useState('');
  const [orientasi, setOrientasi] = useState<'mendatar' | 'tegak'>('mendatar');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [wordNotice, setWordNotice] = useState(false);

  async function loadDokumen() {
    setLoading(true);
    try {
      const res = await fetch('/api/dokumen');
      if (res.ok) {
        const data = await res.json();
        setItems(data.dokumen || []);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDokumen();
  }, []);

  async function handleCreateDesainBebas(e: FormEvent) {
    e.preventDefault();
    if (!namaBaru.trim()) {
      setError('Tuliskan nama dokumen terlebih dahulu.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/dokumen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: namaBaru.trim(),
          jenis: 'desain_bebas',
          orientasi,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal membuat dokumen baru');
        return;
      }
      setShowCreateModal(false);
      router.push(`/dashboard/dokumen/${data.dokumen.dokumen_id}`);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(dokumenId: string, nama: string) {
    if (!confirm(`Hapus dokumen "${nama}"?`)) return;
    const res = await fetch(`/api/dokumen/${dokumenId}`, { method: 'DELETE' });
    if (res.ok) {
      setItems((prev) => prev.filter((d) => d.dokumen_id !== dokumenId));
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Dokumen</h1>
          <p className="mt-1 text-sm text-stone-600">
            Sertifikat, surat, undangan, dan kartu peserta yang dibuat otomatis untuk setiap
            penerima, lalu dilampirkan ke email.
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            onClick={() => {
              setNamaBaru('');
              setOrientasi('mendatar');
              setError('');
              setShowCreateModal(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Buat desain bebas
          </Button>
        )}
      </div>

      {/* Buat dokumen baru */}
      <section className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-4">
        <h2 className="text-sm font-semibold text-stone-900">Buat dokumen baru</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => {
              if (!canEdit) return;
              setNamaBaru('');
              setOrientasi('mendatar');
              setError('');
              setShowCreateModal(true);
            }}
            className="text-left rounded-xl border border-[#e6e4dd] bg-[#faf9f6] hover:border-[#0f766e] hover:bg-[#f2faf8] transition-colors p-5 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#e6f4f1] text-[#0f766e] flex items-center justify-center shrink-0">
                <FileImage className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-semibold text-stone-900">
                  Desain bebas dengan gambar latar
                </div>
                <p className="mt-1 text-xs leading-relaxed text-stone-600">
                  Unggah gambar desain (misalnya slide PowerPoint), lalu letakkan teks variabel dan
                  kode QR di atasnya.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-[#e6f4f1] px-2.5 py-0.5 text-[11px] font-medium text-[#0f5a53]">
                    Tata letak tetap
                  </span>
                  <span className="rounded-full bg-[#e6f4f1] px-2.5 py-0.5 text-[11px] font-medium text-[#0f5a53]">
                    QR dan barcode
                  </span>
                  <span className="rounded-full bg-[#e6f4f1] px-2.5 py-0.5 text-[11px] font-medium text-[#0f5a53]">
                    Proses cepat
                  </span>
                </div>
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setWordNotice(true)}
            className="text-left rounded-xl border border-[#e6e4dd] bg-white hover:border-stone-300 transition-colors p-5"
          >
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-stone-100 text-stone-500 flex items-center justify-center shrink-0">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-semibold text-stone-800">
                    Template Word (.docx)
                  </span>
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                    Tahap lanjutan
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">
                  Unggah file Word berisi penanda seperti {'{{nama}}'}. Cocok untuk surat resmi dan
                  dokumen banyak halaman.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
                    Teks mengalir
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
                    Hasil PDF atau Word
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-600">
                    Proses lebih lama
                  </span>
                </div>
              </div>
            </div>
          </button>
        </div>

        {wordNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center justify-between gap-3">
            <span>
              Konversi Template Word (.docx) akan diaktifkan pada tahap lanjutan setelah fitur QR
              &amp; Absensi selesai. Gunakan <strong>Desain bebas dengan gambar latar</strong> untuk
              membuat sertifikat atau kartu peserta PDF sekarang.
            </span>
            <button
              type="button"
              onClick={() => setWordNotice(false)}
              className="text-amber-700 hover:text-amber-950 font-medium shrink-0"
            >
              Tutup
            </button>
          </div>
        )}
      </section>

      {/* Tabel Dokumen Anda */}
      <section className="rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e6e4dd]">
          <h2 className="text-sm font-semibold text-stone-900">Dokumen Anda</h2>
          <span className="text-xs text-stone-500">{items.length} dokumen</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-stone-500">Memuat daftar dokumen...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-stone-700">Belum ada dokumen.</p>
            <p className="text-xs text-stone-500">
              Pilih &quot;Desain bebas dengan gambar latar&quot; di atas untuk mulai membuat.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#e6e4dd] bg-[#faf9f6] text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                  <th className="px-5 py-3">Nama</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Variabel</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Hasil</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efede7]">
                {items.map((doc) => (
                  <tr key={doc.dokumen_id} className="hover:bg-[#faf9f6]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-stone-900">{doc.nama}</div>
                      <div className="text-xs text-stone-500">
                        Diubah {formatTanggal(doc.updated_at)} · Versi {doc.versi_aktif}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          doc.jenis === 'desain_bebas'
                            ? 'bg-[#e6f4f1] text-[#0f5a53]'
                            : 'bg-sky-50 text-sky-800'
                        }`}
                      >
                        {doc.jenis === 'desain_bebas' ? 'Desain bebas' : 'Template Word'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-stone-700">{doc.jumlah_variabel}</td>
                    <td className="px-4 py-3.5 text-stone-700">{labelBarcode(doc.barcodes)}</td>
                    <td className="px-4 py-3.5 text-stone-700">
                      {labelHasil(doc.format_keluaran)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          doc.status === 'siap'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {doc.status === 'siap' ? 'Siap dipakai' : 'Draf'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => router.push(`/dashboard/dokumen/${doc.dokumen_id}`)}
                        >
                          Buka
                        </Button>
                        {canEdit && (
                          <button
                            type="button"
                            title="Hapus dokumen"
                            onClick={() => handleDelete(doc.dokumen_id, doc.nama)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal buat desain bebas baru */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreateDesainBebas}
            className="w-full max-w-md rounded-2xl bg-white border border-[#e6e4dd] shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-stone-900">
                Buat dokumen desain bebas
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nama-dok">Nama dokumen</Label>
              <Input
                id="nama-dok"
                placeholder="Mis. Sertifikat Pelatihan K3"
                value={namaBaru}
                onChange={(e) => setNamaBaru(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Ukuran dan arah halaman (A4)</Label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setOrientasi('mendatar')}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs ${
                    orientasi === 'mendatar'
                      ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-semibold'
                      : 'border-[#e6e4dd] text-stone-700'
                  }`}
                >
                  <div>Mendatar (Landscape)</div>
                  <div className="text-[11px] font-normal opacity-80">Cocok untuk sertifikat</div>
                </button>
                <button
                  type="button"
                  onClick={() => setOrientasi('tegak')}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs ${
                    orientasi === 'tegak'
                      ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-semibold'
                      : 'border-[#e6e4dd] text-stone-700'
                  }`}
                >
                  <div>Tegak (Portrait)</div>
                  <div className="text-[11px] font-normal opacity-80">Cocok untuk surat/kartu</div>
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? 'Membuka editor...' : 'Lanjut ke editor'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
