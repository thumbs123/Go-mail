'use client';

import { useEffect, useMemo, useRef, useState, ChangeEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Plus,
  QrCode,
  Trash2,
  Type,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';
import { encodeQrMatrix } from '@/lib/qr';

type HurufFont = 'Helvetica' | 'Times-Roman' | 'Courier';
type RataTeks = 'left' | 'center' | 'right';

interface GayaElemen {
  x: number;
  y: number;
  lebarMaksPersen: number;
  huruf: HurufFont;
  ukuranFont: number;
  warna: string;
  tebal: boolean;
  miring: boolean;
  kapital: boolean;
  rata: RataTeks;
  perkecilOtomatis: boolean;
}

interface ElemenStatis extends GayaElemen {
  id: string;
  teks: string;
}

interface VariabelItem {
  kunci: string;
  label: string;
  wajib: boolean;
  gaya: GayaElemen;
}

interface BarcodeItem {
  tujuan: 'verifikasi' | 'absensi' | 'identitas';
  jenis_kode: 'qr' | 'code128';
  variabel_sumber?: string | null;
  x: number;
  y: number;
  ukuran: number;
}

interface SampleRecipient {
  nama: string;
  email: string;
  data_variabel: Record<string, string>;
}

type SelectedTarget =
  | { kind: 'variabel'; index: number }
  | { kind: 'statis'; index: number }
  | { kind: 'barcode'; index: number }
  | null;

const DEFAULT_SAMPLES: SampleRecipient[] = [
  {
    nama: 'Siti Rahmawati, S.Kep',
    email: 'siti.rahmawati@klinik.id',
    data_variabel: {
      nama: 'Siti Rahmawati, S.Kep',
      nomor: 'SERT/K3/0142/2026',
      instansi: 'RSUD Harapan Bangsa',
    },
  },
  {
    nama: 'Dr. Muhammad Hendra Wijaya Kusuma, Sp.OK',
    email: 'hendra.wijaya@rsud.id',
    data_variabel: {
      nama: 'Dr. Muhammad Hendra Wijaya Kusuma, Sp.OK',
      nomor: 'SERT/K3/0143/2026',
      instansi: 'Puskesmas Melati Sejahtera',
    },
  },
  {
    nama: 'Budi Santoso',
    email: 'budi.santoso@contoh.id',
    data_variabel: {
      nama: 'Budi Santoso',
      nomor: 'SERT/K3/0144/2026',
      instansi: 'Klinik Sehat Mandiri',
    },
  },
];

function QrPreviewSvg({ value, size = 76 }: { value: string; size?: number }) {
  const qr = useMemo(() => {
    try {
      return encodeQrMatrix(value || 'CONTOH');
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) return null;
  const total = qr.size + 4;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className="bg-white rounded-sm"
    >
      <rect width={total} height={total} fill="#ffffff" />
      {qr.matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect key={`${r}-${c}`} x={c + 2} y={r + 2} width={1} height={1} fill="#0f172a" />
          ) : null
        )
      )}
    </svg>
  );
}

const DEFAULT_GAYA: GayaElemen = {
  x: 15,
  y: 45,
  lebarMaksPersen: 70,
  huruf: 'Helvetica',
  ukuranFont: 22,
  warna: '#1B2230',
  tebal: false,
  miring: false,
  kapital: false,
  rata: 'center',
  perkecilOtomatis: true,
};

function cssFontFamily(h: HurufFont): string {
  if (h === 'Times-Roman') return 'Georgia, "Times New Roman", serif';
  if (h === 'Courier') return '"Courier New", monospace';
  return 'system-ui, -apple-system, sans-serif';
}

export default function EditorDesainBebasPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useDashboard();
  const canEdit = cekIzin(user.peran, 'dokumen', 'kelola');

  const [loading, setLoading] = useState(true);
  const [nama, setNama] = useState('Sertifikat');
  const [status, setStatus] = useState<'draf' | 'siap'>('draf');
  const [versiAktif, setVersiAktif] = useState(1);
  const [orientasi, setOrientasi] = useState<'mendatar' | 'tegak'>('mendatar');
  const [berkasLatarId, setBerkasLatarId] = useState<string | null>(null);
  const [latarNama, setLatarNama] = useState<string | null>(null);
  const [tampilkanKodeBawah, setTampilkanKodeBawah] = useState(true);
  const [elemenStatis, setElemenStatis] = useState<ElemenStatis[]>([]);
  const [variabel, setVariabel] = useState<VariabelItem[]>([]);
  const [barcodes, setBarcodes] = useState<BarcodeItem[]>([]);
  const [samples, setSamples] = useState<SampleRecipient[]>(DEFAULT_SAMPLES);
  const [sampleIdx, setSampleIdx] = useState(0);

  const [selected, setSelected] = useState<SelectedTarget>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [saveNotice, setSaveNotice] = useState('');
  const [uploadingBg, setUploadingBg] = useState(false);

  const [showAddVar, setShowAddVar] = useState(false);
  const [newVarKunci, setNewVarKunci] = useState('');
  const [newVarLabel, setNewVarLabel] = useState('');

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    target: Exclude<SelectedTarget, null>;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const loadedRef = useRef(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/dokumen/${params.id}`);
        if (!res.ok) {
          router.replace('/dashboard/dokumen');
          return;
        }
        const data = await res.json();
        const dok = data.dokumen;
        setNama(dok.nama || 'Dokumen');
        setStatus(dok.status || 'draf');
        setVersiAktif(dok.versi_aktif || 1);
        setBerkasLatarId(dok.berkas_latar_id || null);
        setLatarNama(dok.latar_nama || null);

        const tl = dok.tata_letak || {};
        setOrientasi(
          tl.orientasi === 'tegak' || Number(dok.tinggi_pt) > Number(dok.lebar_pt)
            ? 'tegak'
            : 'mendatar'
        );
        setTampilkanKodeBawah(tl.tampilkanKodeBawah !== false);

        if (Array.isArray(tl.elemenStatis)) {
          setElemenStatis(
            tl.elemenStatis.map((el: Partial<ElemenStatis>, idx: number) => ({
              ...DEFAULT_GAYA,
              ...el,
              id: el.id || `statis_${idx}`,
              teks: el.teks || 'Teks tetap',
            }))
          );
        } else {
          setElemenStatis([
            {
              ...DEFAULT_GAYA,
              id: 'teks_judul',
              teks: tl.judul || 'SERTIFIKAT',
              x: 15,
              y: 16,
              ukuranFont: 30,
              warna: tl.warnaAksen || '#0F766E',
              tebal: true,
              kapital: true,
            },
            {
              ...DEFAULT_GAYA,
              id: 'teks_subjudul',
              teks: tl.subjudul || 'Diberikan kepada',
              x: 20,
              y: 30,
              lebarMaksPersen: 60,
              ukuranFont: 14,
              warna: '#475569',
            },
          ]);
        }

        const loadedVars: VariabelItem[] = (data.variabel || []).map(
          (v: { kunci: string; label: string; wajib: boolean; gaya?: Partial<GayaElemen> }, idx: number) => {
            const hasPos = v.gaya && typeof v.gaya.x === 'number';
            return {
              kunci: v.kunci,
              label: v.label,
              wajib: v.wajib !== false,
              gaya: {
                ...DEFAULT_GAYA,
                y: hasPos ? Number(v.gaya!.y) : 41 + idx * 12,
                ukuranFont: v.kunci === 'nama' ? 28 : 14,
                tebal: v.kunci === 'nama',
                ...(v.gaya || {}),
              },
            };
          }
        );
        setVariabel(loadedVars);
        if (loadedVars.length > 0) setSelected({ kind: 'variabel', index: 0 });

        setBarcodes(
          (data.barcodes || []).map((b: BarcodeItem) => ({
            tujuan: b.tujuan || 'verifikasi',
            jenis_kode: b.jenis_kode || 'qr',
            variabel_sumber: b.variabel_sumber || null,
            x: Number(b.x ?? 80),
            y: Number(b.y ?? 66),
            ukuran: Number(b.ukuran ?? 82),
          }))
        );

        if (Array.isArray(data.contoh_penerima) && data.contoh_penerima.length > 0) {
          setSamples(
            data.contoh_penerima.map((p: SampleRecipient) => ({
              nama: p.nama || p.email,
              email: p.email,
              data_variabel: {
                nama: p.nama || p.email,
                email: p.email,
                nomor: p.data_variabel?.nomor || 'SERT/K3/0142/2026',
                ...(p.data_variabel || {}),
              },
            }))
          );
        }

        setTimeout(() => {
          loadedRef.current = true;
        }, 50);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.id, router]);

  async function persistDesign(mode: 'simpan' | 'terbitkan') {
    if (!canEdit) return;
    setSaveState('saving');
    setSaveNotice('');
    try {
      const res = await fetch(`/api/dokumen/${params.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: nama.trim() || 'Dokumen tanpa nama',
          mode,
          berkas_latar_id: berkasLatarId,
          orientasi,
          tampilkanKodeBawah,
          elemenStatis,
          variabel,
          barcodes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveState('error');
        setSaveNotice(data.error || 'Gagal menyimpan');
        return;
      }
      setStatus(data.status);
      setVersiAktif(data.versi_aktif);
      setSaveState('saved');
      if (mode === 'terbitkan') {
        setSaveNotice(`Diterbitkan sebagai versi ${data.versi_aktif}. Siap dipilih saat kirim email.`);
      }
    } catch {
      setSaveState('error');
      setSaveNotice('Koneksi gagal saat menyimpan');
    }
  }

  // Simpan otomatis saat desain berubah
  useEffect(() => {
    if (!loadedRef.current || !canEdit) return;
    setSaveState('dirty');
    const timer = setTimeout(() => {
      persistDesign('simpan');
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nama, berkasLatarId, orientasi, tampilkanKodeBawah, elemenStatis, variabel, barcodes]);

  // Drag elemen di kanvas
  useEffect(() => {
    function onPointerMove(e: PointerEvent) {
      const drag = dragRef.current;
      const box = canvasRef.current?.getBoundingClientRect();
      if (!drag || !box) return;

      const dxPct = ((e.clientX - drag.startX) / box.width) * 100;
      const dyPct = ((e.clientY - drag.startY) / box.height) * 100;
      const nx = Math.max(0, Math.min(92, Math.round((drag.origX + dxPct) * 10) / 10));
      const ny = Math.max(0, Math.min(92, Math.round((drag.origY + dyPct) * 10) / 10));

      if (drag.target.kind === 'variabel') {
        const idx = drag.target.index;
        setVariabel((prev) =>
          prev.map((v, i) => (i === idx ? { ...v, gaya: { ...v.gaya, x: nx, y: ny } } : v))
        );
      } else if (drag.target.kind === 'statis') {
        const idx = drag.target.index;
        setElemenStatis((prev) =>
          prev.map((el, i) => (i === idx ? { ...el, x: nx, y: ny } : el))
        );
      } else if (drag.target.kind === 'barcode') {
        const idx = drag.target.index;
        setBarcodes((prev) => prev.map((b, i) => (i === idx ? { ...b, x: nx, y: ny } : b)));
      }
    }
    function onPointerUp() {
      dragRef.current = null;
    }
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  async function handleUploadBg(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingBg(true);
    setSaveNotice('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/berkas', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        setSaveNotice(data.error || 'Gagal mengunggah gambar latar');
        return;
      }
      setBerkasLatarId(data.berkas.berkas_id);
      setLatarNama(data.berkas.nama_asli);
    } finally {
      setUploadingBg(false);
    }
  }

  function handleAddStaticText() {
    const id = `teks_${Date.now()}`;
    const next: ElemenStatis = {
      ...DEFAULT_GAYA,
      id,
      teks: 'Teks baru di sertifikat',
      x: 20,
      y: 62,
      lebarMaksPersen: 60,
      ukuranFont: 14,
      tebal: false,
    };
    setElemenStatis((prev) => {
      const updated = [...prev, next];
      setSelected({ kind: 'statis', index: updated.length - 1 });
      return updated;
    });
  }

  function handleAddBarcode() {
    if (barcodes.length >= 3) return;
    const next: BarcodeItem = {
      tujuan: 'verifikasi',
      jenis_kode: 'qr',
      variabel_sumber: null,
      x: 78,
      y: 65,
      ukuran: 82,
    };
    setBarcodes((prev) => {
      const updated = [...prev, next];
      setSelected({ kind: 'barcode', index: updated.length - 1 });
      return updated;
    });
  }

  function handleAddVariable() {
    const cleanKey = newVarKunci
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (!cleanKey) return;
    if (variabel.some((v) => v.kunci === cleanKey)) return;
    const item: VariabelItem = {
      kunci: cleanKey,
      label: newVarLabel.trim() || cleanKey,
      wajib: true,
      gaya: { ...DEFAULT_GAYA, x: 15, y: 55, ukuranFont: 16 },
    };
    setVariabel((prev) => {
      const updated = [...prev, item];
      setSelected({ kind: 'variabel', index: updated.length - 1 });
      return updated;
    });
    setNewVarKunci('');
    setNewVarLabel('');
    setShowAddVar(false);
  }

  function jumpToLongestName() {
    let bestIdx = 0;
    let bestLen = -1;
    samples.forEach((s, i) => {
      const len = (s.nama || '').length;
      if (len > bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    });
    setSampleIdx(bestIdx);
  }

  const currentSample = samples[sampleIdx] || DEFAULT_SAMPLES[0];

  function resolveSampleValue(kunci: string): string {
    return (
      currentSample.data_variabel?.[kunci] ||
      (kunci === 'nama' ? currentSample.nama : '') ||
      (kunci === 'email' ? currentSample.email : '') ||
      `[${kunci}]`
    );
  }

  const selectedGaya: GayaElemen | null =
    selected?.kind === 'variabel'
      ? variabel[selected.index]?.gaya || null
      : selected?.kind === 'statis'
        ? elemenStatis[selected.index] || null
        : null;

  function updateSelectedGaya(patch: Partial<GayaElemen>) {
    if (!selected) return;
    if (selected.kind === 'variabel') {
      const idx = selected.index;
      setVariabel((prev) =>
        prev.map((v, i) => (i === idx ? { ...v, gaya: { ...v.gaya, ...patch } } : v))
      );
    } else if (selected.kind === 'statis') {
      const idx = selected.index;
      setElemenStatis((prev) =>
        prev.map((el, i) => (i === idx ? { ...el, ...patch } : el))
      );
    }
  }

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-stone-500">
        Memuat editor desain dokumen...
      </div>
    );
  }

  const pageWidthPt = orientasi === 'mendatar' ? 841.89 : 595.28;
  const previewQuery = new URLSearchParams({
    nama: resolveSampleValue('nama'),
    nomor: resolveSampleValue('nomor'),
    instansi: resolveSampleValue('instansi'),
  }).toString();

  return (
    <div className="max-w-[1380px] mx-auto space-y-4">
      {/* Bilah atas */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e6e4dd] bg-white px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => router.push('/dashboard/dokumen')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e4dd] px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali
          </button>

          <div className="min-w-0">
            <div className="text-[11px] text-stone-500">
              Nama desain dokumen · Versi {versiAktif} ({status === 'siap' ? 'Siap dipakai' : 'Draf'})
            </div>
            <input
              type="text"
              value={nama}
              disabled={!canEdit}
              onChange={(e) => setNama(e.target.value)}
              className="text-sm font-semibold text-stone-900 bg-transparent border-b border-transparent focus:border-[#0f766e] focus:outline-none w-64 max-w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              saveState === 'error'
                ? 'bg-red-50 text-red-700'
                : saveState === 'saving' || saveState === 'dirty'
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-[#e6f4f1] text-[#0f5a53]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                saveState === 'error'
                  ? 'bg-red-500'
                  : saveState === 'saving' || saveState === 'dirty'
                    ? 'bg-amber-500'
                    : 'bg-[#0f766e]'
              }`}
            />
            {saveState === 'saving'
              ? 'Menyimpan...'
              : saveState === 'dirty'
                ? 'Perubahan belum tersimpan'
                : saveState === 'error'
                  ? 'Gagal menyimpan'
                  : 'Tersimpan otomatis'}
          </span>

          <a
            href={`/api/dokumen/${params.id}/pratinjau?${previewQuery}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6e4dd] bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Pratinjau PDF
          </a>

          {canEdit && (
            <Button type="button" onClick={() => persistDesign('terbitkan')}>
              Terbitkan dokumen
            </Button>
          )}
        </div>
      </header>

      {saveNotice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            saveState === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {saveNotice}
        </div>
      )}

      {/* Tata letak 3 kolom */}
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr_290px] gap-4 items-start">
        {/* Panel Kiri: Latar, Variabel, Elemen Lain */}
        <aside className="rounded-2xl border border-[#e6e4dd] bg-white p-4 space-y-5">
          <div className="space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Latar dokumen
            </div>

            <div className="rounded-xl border border-[#e6e4dd] bg-[#faf9f6] p-2.5 space-y-2">
              {berkasLatarId ? (
                <img
                  src={`/api/berkas/${berkasLatarId}`}
                  alt="Latar dokumen"
                  className="w-full h-28 object-cover rounded-lg border border-[#e6e4dd]"
                />
              ) : (
                <div className="w-full h-24 rounded-lg border border-dashed border-stone-300 flex items-center justify-center text-xs text-stone-400">
                  Bingkai standar putih
                </div>
              )}
              <div className="text-xs font-medium text-stone-800 truncate">
                {latarNama || 'Tanpa gambar latar'}
              </div>
              <div className="text-[11px] text-stone-500">
                A4 {orientasi === 'mendatar' ? 'mendatar (842 x 595 pt)' : 'tegak (595 x 842 pt)'}
              </div>

              {canEdit && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-[#e6e4dd] bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50">
                    <ImagePlus className="h-3.5 w-3.5 text-[#0f766e]" />
                    <span>{uploadingBg ? 'Mengunggah...' : berkasLatarId ? 'Ganti latar' : 'Unggah latar'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      onChange={handleUploadBg}
                      className="hidden"
                    />
                  </label>
                  {berkasLatarId && (
                    <button
                      type="button"
                      onClick={() => {
                        setBerkasLatarId(null);
                        setLatarNama(null);
                      }}
                      className="rounded-lg px-2 py-1.5 text-xs text-stone-500 hover:text-red-600"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setOrientasi('mendatar')}
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  orientasi === 'mendatar'
                    ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-medium'
                    : 'border-[#e6e4dd] text-stone-600'
                }`}
              >
                Mendatar
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setOrientasi('tegak')}
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  orientasi === 'tegak'
                    ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-medium'
                    : 'border-[#e6e4dd] text-stone-600'
                }`}
              >
                Tegak
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-stone-500">
              Tips: Desain di PowerPoint atau Canva tanpa teks yang berubah-ubah, ekspor sebagai PNG
              atau JPG, lalu unggah di sini.
            </p>
          </div>

          {/* Variabel */}
          <div className="space-y-2 border-t border-[#efede7] pt-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Variabel di dokumen
            </div>
            <div className="space-y-1.5">
              {variabel.map((v, idx) => {
                const isSel = selected?.kind === 'variabel' && selected.index === idx;
                return (
                  <button
                    key={v.kunci}
                    type="button"
                    onClick={() => setSelected({ kind: 'variabel', index: idx })}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                      isSel
                        ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-medium'
                        : 'border-[#e6e4dd] bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <span className="truncate">{v.label}</span>
                    <span className="ml-2 shrink-0 text-[10px] font-mono text-stone-500">
                      {`{{${v.kunci}}}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {canEdit && !showAddVar && (
              <button
                type="button"
                onClick={() => setShowAddVar(true)}
                className="w-full flex items-center justify-center gap-1 rounded-xl border border-dashed border-stone-300 py-2 text-xs font-medium text-stone-600 hover:border-[#0f766e] hover:text-[#0f766e]"
              >
                <Plus className="h-3.5 w-3.5" />
                Variabel baru
              </button>
            )}

            {showAddVar && (
              <div className="rounded-xl border border-[#e6e4dd] bg-[#faf9f6] p-2.5 space-y-2">
                <Input
                  placeholder="Nama tampil (mis. Jabatan)"
                  value={newVarLabel}
                  onChange={(e) => setNewVarLabel(e.target.value)}
                />
                <Input
                  placeholder="Kunci (mis. jabatan)"
                  value={newVarKunci}
                  onChange={(e) => setNewVarKunci(e.target.value)}
                />
                <div className="flex gap-1.5">
                  <Button type="button" size="sm" onClick={handleAddVariable}>
                    Tambah
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAddVar(false)}
                  >
                    Batal
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Elemen lain */}
          <div className="space-y-2 border-t border-[#efede7] pt-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Elemen lain
            </div>
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={!canEdit || barcodes.length >= 3}
                onClick={handleAddBarcode}
                className="w-full flex items-center gap-2 rounded-xl border border-[#e6e4dd] px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                <QrCode className="h-4 w-4 text-[#0f766e]" />
                <span>{barcodes.length > 0 ? 'Tambah QR lagi' : 'Barcode atau QR'}</span>
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={handleAddStaticText}
                className="w-full flex items-center gap-2 rounded-xl border border-[#e6e4dd] px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                <Type className="h-4 w-4 text-[#0f766e]" />
                <span>Teks tetap</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Tengah: Kanvas Pratinjau & Drag */}
        <section className="space-y-3">
          <div className="rounded-2xl border border-[#e6e4dd] bg-[#f1efe8] p-4 flex items-center justify-center overflow-auto">
            <div
              ref={canvasRef}
              onClick={() => setSelected(null)}
              className="relative bg-white shadow-md select-none overflow-hidden w-full"
              style={{
                maxWidth: orientasi === 'mendatar' ? 760 : 540,
                aspectRatio: orientasi === 'mendatar' ? '841.89 / 595.28' : '595.28 / 841.89',
              }}
            >
              {berkasLatarId ? (
                <img
                  src={`/api/berkas/${berkasLatarId}`}
                  alt="Latar"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                />
              ) : (
                <div className="absolute inset-3 border-2 border-[#0f766e] pointer-events-none">
                  <div className="absolute inset-1.5 border border-stone-300" />
                </div>
              )}

              {/* Elemen teks tetap */}
              {elemenStatis.map((el, idx) => {
                const isSel = selected?.kind === 'statis' && selected.index === idx;
                const val = el.kapital ? el.teks.toUpperCase() : el.teks;
                return (
                  <div
                    key={el.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'statis', index: idx });
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'statis', index: idx });
                      if (!canEdit) return;
                      dragRef.current = {
                        target: { kind: 'statis', index: idx },
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: el.x,
                        origY: el.y,
                      };
                    }}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.lebarMaksPersen}%`,
                      color: el.warna,
                      fontFamily: cssFontFamily(el.huruf),
                      fontSize: `${(el.ukuranFont / pageWidthPt) * 100 * 7.2}px`,
                      fontWeight: el.tebal ? 700 : 400,
                      fontStyle: el.miring ? 'italic' : 'normal',
                      textAlign: el.rata,
                    }}
                    className={`absolute cursor-move px-1 py-0.5 rounded transition-shadow ${
                      isSel
                        ? 'ring-2 ring-[#0f766e] bg-[#0f766e]/5'
                        : 'hover:ring-1 hover:ring-[#0f766e]/50'
                    }`}
                  >
                    {isSel && (
                      <span className="absolute -top-5 left-0 rounded bg-[#0f766e] px-1.5 py-0.5 text-[10px] font-medium text-white whitespace-nowrap">
                        Teks tetap
                      </span>
                    )}
                    {val}
                  </div>
                );
              })}

              {/* Elemen variabel */}
              {variabel.map((v, idx) => {
                const isSel = selected?.kind === 'variabel' && selected.index === idx;
                const rawVal = resolveSampleValue(v.kunci);
                const val = v.gaya.kapital ? rawVal.toUpperCase() : rawVal;
                return (
                  <div
                    key={v.kunci}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'variabel', index: idx });
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'variabel', index: idx });
                      if (!canEdit) return;
                      dragRef.current = {
                        target: { kind: 'variabel', index: idx },
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: v.gaya.x,
                        origY: v.gaya.y,
                      };
                    }}
                    style={{
                      left: `${v.gaya.x}%`,
                      top: `${v.gaya.y}%`,
                      width: `${v.gaya.lebarMaksPersen}%`,
                      color: v.gaya.warna,
                      fontFamily: cssFontFamily(v.gaya.huruf),
                      fontSize: `${(v.gaya.ukuranFont / pageWidthPt) * 100 * 7.2}px`,
                      fontWeight: v.gaya.tebal ? 700 : 400,
                      fontStyle: v.gaya.miring ? 'italic' : 'normal',
                      textAlign: v.gaya.rata,
                    }}
                    className={`absolute cursor-move px-1 py-0.5 rounded transition-shadow ${
                      isSel
                        ? 'ring-2 ring-[#0f766e] bg-[#0f766e]/5'
                        : 'hover:ring-1 hover:ring-[#0f766e]/50'
                    }`}
                  >
                    {isSel && (
                      <span className="absolute -top-5 left-0 rounded bg-[#0f766e] px-1.5 py-0.5 text-[10px] font-medium text-white whitespace-nowrap">
                        {v.label}
                      </span>
                    )}
                    {val}
                  </div>
                );
              })}

              {/* Elemen QR / Barcode */}
              {barcodes.map((b, idx) => {
                const isSel = selected?.kind === 'barcode' && selected.index === idx;
                const qrPctWidth = (b.ukuran / pageWidthPt) * 100;
                const qrText =
                  b.tujuan === 'identitas' && b.variabel_sumber
                    ? resolveSampleValue(b.variabel_sumber)
                    : `https://gomail.local/verifikasi/${resolveSampleValue('nomor')}`;
                return (
                  <div
                    key={idx}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'barcode', index: idx });
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelected({ kind: 'barcode', index: idx });
                      if (!canEdit) return;
                      dragRef.current = {
                        target: { kind: 'barcode', index: idx },
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: b.x,
                        origY: b.y,
                      };
                    }}
                    style={{
                      left: `${b.x}%`,
                      top: `${b.y}%`,
                      width: `${qrPctWidth}%`,
                    }}
                    className={`absolute cursor-move flex flex-col items-center p-1 rounded bg-white/95 ${
                      isSel ? 'ring-2 ring-[#0f766e]' : 'hover:ring-1 hover:ring-[#0f766e]/50'
                    }`}
                  >
                    {isSel && (
                      <span className="absolute -top-5 left-0 rounded bg-[#0f766e] px-1.5 py-0.5 text-[10px] font-medium text-white whitespace-nowrap">
                        QR {b.tujuan}
                      </span>
                    )}
                    <QrPreviewSvg value={qrText} size={74} />
                    {tampilkanKodeBawah && (
                      <span className="mt-0.5 text-[8px] font-mono text-stone-600 truncate max-w-full">
                        {resolveSampleValue('nomor')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Switcher penerima contoh */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e6e4dd] bg-white px-4 py-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSampleIdx((i) => (i - 1 + samples.length) % samples.length)}
                className="p-1.5 rounded-lg border border-[#e6e4dd] hover:bg-stone-50"
              >
                <ChevronLeft className="h-4 w-4 text-stone-600" />
              </button>
              <span className="text-xs text-stone-700">
                Penerima <strong>{sampleIdx + 1}</strong> dari {samples.length} ·{' '}
                <strong>{currentSample.nama}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSampleIdx((i) => (i + 1) % samples.length)}
                className="p-1.5 rounded-lg border border-[#e6e4dd] hover:bg-stone-50"
              >
                <ChevronRight className="h-4 w-4 text-stone-600" />
              </button>
            </div>

            <button
              type="button"
              onClick={jumpToLongestName}
              className="rounded-lg border border-[#e6e4dd] px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Lihat nama terpanjang
            </button>
          </div>
        </section>

        {/* Panel Kanan: Inspektor Elemen & Pemeriksaan Otomatis */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-4 space-y-4">
            {selected === null ? (
              <div className="text-xs text-stone-500 py-4 text-center">
                Klik elemen teks, variabel, atau QR di kanvas untuk mengubah tampilannya.
              </div>
            ) : selected.kind === 'barcode' && barcodes[selected.index] ? (
              (() => {
                const idx = selected.index;
                const b = barcodes[idx];
                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-stone-900">Pengaturan Kode QR</span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setBarcodes((prev) => prev.filter((_, i) => i !== idx));
                            setSelected(null);
                          }}
                          className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus
                        </button>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-stone-600">Tujuan pemindaian</label>
                      <select
                        disabled={!canEdit}
                        value={b.tujuan}
                        onChange={(e) => {
                          const tujuan = e.target.value as BarcodeItem['tujuan'];
                          setBarcodes((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, tujuan } : item))
                          );
                        }}
                        className="w-full rounded-lg border border-[#e6e4dd] px-2.5 py-2 text-xs bg-white"
                      >
                        <option value="verifikasi">Verifikasi keaslian dokumen</option>
                        <option value="absensi">Absensi acara</option>
                        <option value="identitas">Identitas (isi dari variabel)</option>
                      </select>
                    </div>

                    {b.tujuan === 'identitas' && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-stone-600">Ambil isi dari variabel</label>
                        <select
                          disabled={!canEdit}
                          value={b.variabel_sumber || 'nomor'}
                          onChange={(e) => {
                            const variabel_sumber = e.target.value;
                            setBarcodes((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, variabel_sumber } : item
                              )
                            );
                          }}
                          className="w-full rounded-lg border border-[#e6e4dd] px-2.5 py-2 text-xs bg-white"
                        >
                          {variabel.map((v) => (
                            <option key={v.kunci} value={v.kunci}>
                              {v.label} ({`{{${v.kunci}}}`})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-stone-600">
                        <span>Ukuran QR</span>
                        <span>{b.ukuran} pt</span>
                      </div>
                      <input
                        type="range"
                        min={48}
                        max={160}
                        disabled={!canEdit}
                        value={b.ukuran}
                        onChange={(e) => {
                          const ukuran = Number(e.target.value);
                          setBarcodes((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, ukuran } : item))
                          );
                        }}
                        className="w-full accent-[#0f766e]"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={tampilkanKodeBawah}
                        onChange={(e) => setTampilkanKodeBawah(e.target.checked)}
                        className="accent-[#0f766e]"
                      />
                      <span>Tampilkan kode nomor di bawah QR</span>
                    </label>
                  </div>
                );
              })()
            ) : selectedGaya ? (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-900">
                    {selected.kind === 'variabel'
                      ? `Variabel: ${variabel[selected.index]?.label}`
                      : 'Teks tetap'}
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        if (selected.kind === 'variabel') {
                          const idx = selected.index;
                          setVariabel((prev) => prev.filter((_, i) => i !== idx));
                        } else {
                          const idx = selected.index;
                          setElemenStatis((prev) => prev.filter((_, i) => i !== idx));
                        }
                        setSelected(null);
                      }}
                      className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </button>
                  )}
                </div>

                {selected.kind === 'statis' && elemenStatis[selected.index] && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-stone-600">Isi teks</label>
                    <Input
                      disabled={!canEdit}
                      value={elemenStatis[selected.index].teks}
                      onChange={(e) => {
                        const idx = selected.index;
                        const teks = e.target.value;
                        setElemenStatis((prev) =>
                          prev.map((el, i) => (i === idx ? { ...el, teks } : el))
                        );
                      }}
                    />
                  </div>
                )}

                {selected.kind === 'variabel' && variabel[selected.index] && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-stone-600">Isi dari variabel</label>
                    <Input
                      disabled={!canEdit}
                      value={variabel[selected.index].label}
                      onChange={(e) => {
                        const idx = selected.index;
                        const label = e.target.value;
                        setVariabel((prev) =>
                          prev.map((v, i) => (i === idx ? { ...v, label } : v))
                        );
                      }}
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-stone-600">Huruf</label>
                  <select
                    disabled={!canEdit}
                    value={selectedGaya.huruf}
                    onChange={(e) =>
                      updateSelectedGaya({ huruf: e.target.value as HurufFont })
                    }
                    className="w-full rounded-lg border border-[#e6e4dd] px-2.5 py-2 text-xs bg-white"
                  >
                    <option value="Helvetica">Helvetica (Sans-serif rapi)</option>
                    <option value="Times-Roman">Times Roman (Klasik serif)</option>
                    <option value="Courier">Courier (Monospace kode)</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-stone-600">Ukuran (pt)</label>
                    <Input
                      type="number"
                      min={6}
                      max={96}
                      disabled={!canEdit}
                      value={selectedGaya.ukuranFont}
                      onChange={(e) =>
                        updateSelectedGaya({
                          ukuranFont: Math.max(6, Math.min(96, Number(e.target.value) || 14)),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-stone-600">Warna</label>
                    <div className="flex items-center gap-1.5 rounded-lg border border-[#e6e4dd] px-2 py-1.5">
                      <input
                        type="color"
                        disabled={!canEdit}
                        value={selectedGaya.warna}
                        onChange={(e) => updateSelectedGaya({ warna: e.target.value })}
                        className="h-5 w-6 border-0 bg-transparent cursor-pointer"
                      />
                      <span className="text-[11px] font-mono text-stone-700">
                        {selectedGaya.warna.toUpperCase()}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-stone-600">Gaya dan rata teks</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateSelectedGaya({ tebal: !selectedGaya.tebal })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold ${
                        selectedGaya.tebal
                          ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53]'
                          : 'border-[#e6e4dd] text-stone-700'
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateSelectedGaya({ miring: !selectedGaya.miring })}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs italic ${
                        selectedGaya.miring
                          ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53]'
                          : 'border-[#e6e4dd] text-stone-700'
                      }`}
                    >
                      I
                    </button>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateSelectedGaya({ kapital: !selectedGaya.kapital })}
                      className={`px-2 py-1.5 rounded-lg border text-xs font-medium ${
                        selectedGaya.kapital
                          ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53]'
                          : 'border-[#e6e4dd] text-stone-700'
                      }`}
                    >
                      AA
                    </button>
                    <div className="ml-auto flex gap-1">
                      {(['left', 'center', 'right'] as RataTeks[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          disabled={!canEdit}
                          onClick={() => updateSelectedGaya({ rata: r })}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] ${
                            selectedGaya.rata === r
                              ? 'border-[#0f766e] bg-[#e6f4f1] text-[#0f5a53] font-semibold'
                              : 'border-[#e6e4dd] text-stone-600'
                          }`}
                        >
                          {r === 'left' ? 'Kiri' : r === 'center' ? 'Tengah' : 'Kanan'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-stone-600">
                    <span>Lebar maksimum</span>
                    <span>{selectedGaya.lebarMaksPersen}% halaman</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={95}
                    disabled={!canEdit}
                    value={selectedGaya.lebarMaksPersen}
                    onChange={(e) =>
                      updateSelectedGaya({ lebarMaksPersen: Number(e.target.value) })
                    }
                    className="w-full accent-[#0f766e]"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={selectedGaya.perkecilOtomatis}
                    onChange={(e) => updateSelectedGaya({ perkecilOtomatis: e.target.checked })}
                    className="mt-0.5 accent-[#0f766e]"
                  />
                  <span>
                    Perkecil otomatis bila nama terlalu panjang, sampai batas 70% dari ukuran awal
                  </span>
                </label>
              </div>
            ) : null}
          </div>

          {/* Pemeriksaan otomatis */}
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-4 space-y-2.5">
            <div className="text-xs font-semibold text-stone-900">Pemeriksaan otomatis</div>
            <ul className="space-y-2 text-xs">
              <li className="flex items-start gap-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  Nama terpanjang ({Math.max(...samples.map((s) => (s.nama || '').length))} karakter)
                  {variabel.some((v) => v.kunci === 'nama' && v.gaya.perkecilOtomatis)
                    ? ' muat dengan pengecilan otomatis.'
                    : ' menggunakan ukuran tetap.'}
                </span>
              </li>
              <li className="flex items-start gap-2 text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{variabel.length} variabel aktif terpasang di desain.</span>
              </li>
              {!berkasLatarId && (
                <li className="flex items-start gap-2 text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Menggunakan bingkai putih standar. Unggah gambar latar bila sudah siap.</span>
                </li>
              )}
              {barcodes.length === 0 && (
                <li className="flex items-start gap-2 text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Belum ada kode QR verifikasi/absensi.</span>
                </li>
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
