'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, Plus } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface TemplateItem {
  template_id: string;
  nama: string;
  kategori: 'undangan' | 'pengumuman' | 'pengingat' | 'sertifikat';
  subjek: string;
  isi_teks: string;
  variabel_terdeteksi: string[];
  jumlah_dipakai: number;
  dokumen_id: string | null;
  dokumen_nama: string | null;
  updated_at: string;
}

interface DokumenOption {
  dokumen_id: string;
  nama: string;
}

const KATEGORI_TABS = [
  { key: 'semua', label: 'Semua' },
  { key: 'undangan', label: 'Undangan' },
  { key: 'pengumuman', label: 'Pengumuman' },
  { key: 'pengingat', label: 'Pengingat' },
  { key: 'lampiran', label: 'Dengan lampiran' },
];

const VARIABEL_CHIP = ['nama', 'nomor', 'instansi', 'tanggal', 'kegiatan'];

export default function TemplateEmailPage() {
  const { user } = useDashboard();
  const router = useRouter();
  const canEdit = cekIzin(user.peran, 'template', 'kelola');
  const canSend = cekIzin(user.peran, 'kirim', 'kelola');

  const [items, setItems] = useState<TemplateItem[]>([]);
  const [totalAll, setTotalAll] = useState(0);
  const [docs, setDocs] = useState<DokumenOption[]>([]);
  const [kategori, setKategori] = useState('semua');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nama, setNama] = useState('');
  const [katForm, setKatForm] = useState<'undangan' | 'pengumuman' | 'pengingat' | 'sertifikat'>('undangan');
  const [subjek, setSubjek] = useState('');
  const [isiTeks, setIsiTeks] = useState('');
  const [dokumenId, setDokumenId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function loadTemplates() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (kategori !== 'semua') params.set('kategori', kategori);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/template-email?${params.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setItems(d.templates || []);
        setTotalAll(d.total ?? (d.templates?.length || 0));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kategori]);

  useEffect(() => {
    fetch('/api/dokumen-siap')
      .then((r) => (r.ok ? r.json() : { dokumen: [] }))
      .then((d) => setDocs(d.dokumen || []));
  }, []);

  function openNew() {
    setEditingId(null);
    setNama('');
    setKatForm('undangan');
    setSubjek('');
    setIsiTeks('Yth. {{nama}},\n\n');
    setDokumenId('');
    setError('');
    setShowModal(true);
  }

  function openEdit(t: TemplateItem) {
    setEditingId(t.template_id);
    setNama(t.nama);
    setKatForm(t.kategori);
    setSubjek(t.subjek);
    setIsiTeks(t.isi_teks);
    setDokumenId(t.dokumen_id || '');
    setError('');
    setShowModal(true);
  }

  async function handleUseTemplate(templateId: string) {
    const res = await fetch('/api/kampanye', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ template_id: templateId }),
    });
    if (res.ok) {
      const data = await res.json();
      router.push(`/dashboard/kirim?kampanye=${data.kampanye.kampanye_id}`);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/template-email', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template_id: editingId || undefined,
          nama,
          kategori: katForm,
          subjek,
          isi_teks: isiTeks,
          dokumen_id: dokumenId || null,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Gagal menyimpan template');
        return;
      }
      setShowModal(false);
      await loadTemplates();
    } finally {
      setSaving(false);
    }
  }

  function insertVar(v: string) {
    setIsiTeks((prev) => `${prev}{{${v}}}`);
  }

  function renderSubjekChips(raw: string) {
    const parts = raw.split(/(\{\{[a-zA-Z0-9_]+\}\})/g);
    return parts.map((p, idx) => {
      if (p.startsWith('{{') && p.endsWith('}}')) {
        return (
          <span
            key={idx}
            className="inline-block rounded-md bg-[#e6f4f1] px-1.5 py-0.5 text-[11px] font-medium text-[#0f5a53] mx-0.5"
          >
            {p.slice(2, -2)}
          </span>
        );
      }
      return <span key={idx}>{p}</span>;
    });
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Template email</h1>
          <p className="text-sm text-stone-500">
            Susunan email yang bisa dipakai berulang. Bagian bertanda{' '}
            <span className="inline-block rounded bg-[#e6f4f1] px-1.5 py-0.5 text-xs font-medium text-[#0f5a53]">
              nama
            </span>{' '}
            diisi otomatis dari file penerima.
          </p>
        </div>

        {canEdit && (
          <Button
            onClick={openNew}
            className="bg-[#0f766e] hover:bg-[#0d5f59] text-white rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Template baru
          </Button>
        )}
      </div>

      {/* Filter & Cari */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadTemplates()}
            placeholder="Cari nama atau subjek template"
            className="pl-10 rounded-xl border-[#e6e4dd] bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {KATEGORI_TABS.map((tab) => {
            const active = kategori === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setKategori(tab.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#0f766e] text-white'
                    : 'bg-white border border-[#e6e4dd] text-stone-700 hover:bg-stone-50'
                }`}
              >
                {tab.label}
                {tab.key === 'semua' ? ` ${totalAll}` : ''}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-stone-500">Memuat template...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-10 text-center text-sm text-stone-500">
          Belum ada template yang cocok.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((t) => (
            <div
              key={t.template_id}
              className="rounded-2xl border border-[#e6e4dd] bg-white p-4 flex flex-col justify-between"
            >
              <div>
                {/* Mini pratinjau kartu */}
                <div className="rounded-xl bg-[#f6f5f0] p-3.5 mb-4">
                  <div className="rounded-lg bg-white p-3 border border-[#eceae4] shadow-2xs">
                    <div className="text-xs font-semibold text-stone-800 leading-snug mb-2">
                      {renderSubjekChips(t.subjek)}
                    </div>
                    <p className="text-[11px] text-stone-500 line-clamp-3 whitespace-pre-line">
                      {t.isi_teks}
                    </p>
                  </div>
                </div>

                <h3 className="text-base font-bold text-stone-900">{t.nama}</h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Dipakai {t.jumlah_dipakai} kali · diubah{' '}
                  {new Date(t.updated_at).toLocaleDateString('id-ID')}
                </p>

                <div className="flex flex-wrap gap-1.5 mt-3 mb-4">
                  <span className="rounded-full bg-[#e6f4f1] px-2.5 py-0.5 text-[11px] font-medium text-[#0f5a53]">
                    {t.variabel_terdeteksi?.length || 0} variabel
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      t.dokumen_nama
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {t.dokumen_nama ? `Lampiran ${t.dokumen_nama}` : 'Tanpa lampiran'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canSend && (
                  <Button
                    type="button"
                    onClick={() => handleUseTemplate(t.template_id)}
                    className="bg-[#0f766e] hover:bg-[#0d5f59] text-white rounded-xl text-xs h-9"
                  >
                    Pakai template
                  </Button>
                )}
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => openEdit(t)}
                    className="rounded-xl border-[#e6e4dd] text-stone-700 text-xs h-9"
                  >
                    Ubah
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Editor Template (tanpa HTML mentah) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl border border-[#e6e4dd] max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold text-stone-900 mb-1">
              {editingId ? 'Ubah template email' : 'Buat template email baru'}
            </h2>
            <p className="text-xs text-stone-500 mb-4">
              Tulis pesan seperti mengetik email biasa. Gunakan tombol variabel untuk menyisipkan data penerima.
            </p>

            {error && (
              <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Nama template</Label>
                  <Input
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Contoh: Undangan Seminar"
                  />
                </div>
                <div>
                  <Label>Kategori</Label>
                  <select
                    value={katForm}
                    onChange={(e) => setKatForm(e.target.value as typeof katForm)}
                    className="w-full h-10 rounded-md border border-[#e6e4dd] bg-white px-3 text-sm"
                  >
                    <option value="undangan">Undangan</option>
                    <option value="pengumuman">Pengumuman</option>
                    <option value="pengingat">Pengingat</option>
                    <option value="sertifikat">Sertifikat</option>
                  </select>
                </div>
              </div>

              <div>
                <Label>Subjek email</Label>
                <Input
                  required
                  value={subjek}
                  onChange={(e) => setSubjek(e.target.value)}
                  placeholder="Undangan Acara untuk {{nama}}"
                />
              </div>

              <div>
                <Label>Isi pesan</Label>
                <textarea
                  required
                  rows={8}
                  value={isiTeks}
                  onChange={(e) => setIsiTeks(e.target.value)}
                  placeholder="Tulis isi email di sini..."
                  className="w-full rounded-xl border border-[#e6e4dd] p-3 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#0f766e]"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-stone-500 mr-1">Sisipkan variabel:</span>
                  {VARIABEL_CHIP.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertVar(v)}
                      className="rounded-lg border border-[#e6e4dd] bg-[#f8f7f3] px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-[#e6f4f1] hover:text-[#0f5a53]"
                    >
                      {`+ {{${v}}}`}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label>Dokumen lampiran bawaan (opsional)</Label>
                <select
                  value={dokumenId}
                  onChange={(e) => setDokumenId(e.target.value)}
                  className="w-full h-10 rounded-md border border-[#e6e4dd] bg-white px-3 text-sm"
                >
                  <option value="">Tanpa lampiran dokumen</option>
                  {docs.map((d) => (
                    <option key={d.dokumen_id} value={d.dokumen_id}>
                      {d.nama}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  {saving ? 'Menyimpan...' : 'Simpan template'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
