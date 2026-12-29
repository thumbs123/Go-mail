'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Check,
  FileSpreadsheet,
  Mail,
  AlertCircle,
  CheckCircle2,
  Bold,
  Italic,
  Underline,
  Link2,
  List,
  MousePointerClick,
  QrCode,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { extractVariables, renderVariables } from '@/lib/text-format';

interface CampaignState {
  kampanye_id: string;
  nama: string;
  status: string;
  langkah_terakhir: number;
  pengirim_id: string | null;
  nama_tampil_pengirim: string | null;
  balas_ke: string | null;
  template_id: string | null;
  subjek: string;
  isi_teks: string;
  pakai_dokumen: boolean;
  dokumen_id: string | null;
  pola_nama_lampiran: string;
  cara_kirim_dokumen: 'lampiran' | 'tautan';
  email_uji_terakhir: string | null;
  email_uji_dikirim_pada: string | null;
  total_penerima: number;
  impor_nama_file: string | null;
  impor_total_baris: number;
  impor_jumlah_kolom: number;
  impor_jumlah_valid: number;
  impor_jumlah_format_salah: number;
  impor_jumlah_duplikat: number;
  impor_jumlah_ditekan: number;
  impor_kolom_header: string[];
  impor_pemetaan_kolom: Record<string, string>;
  impor_contoh_baris: Record<string, string>[];
  impor_baris_dilewati: { baris: number; email: string; alasan: string }[];
}

interface PengirimOpt {
  pengirim_id: string;
  email: string;
  nama_tampil: string;
  jenis: string;
  status: string;
  kuota_harian: number;
  jeda_detik: number;
  terpakai_hari_ini: number;
}

interface TemplateOpt {
  template_id: string;
  nama: string;
  subjek: string;
  isi_teks: string;
  dokumen_id: string | null;
}

interface DokumenOpt {
  dokumen_id: string;
  nama: string;
  jenis: string;
  variabel_kunci: string[];
  punya_qr: boolean;
  tata_letak?: { judul?: string; subjudul?: string; keterangan?: string };
}

interface PreviewRecipient {
  nama: string;
  email: string;
  data_variabel: Record<string, string>;
}

const LANGKAH = [
  { num: 1, label: 'Penerima' },
  { num: 2, label: 'Pengirim' },
  { num: 3, label: 'Isi email' },
  { num: 4, label: 'Dokumen' },
  { num: 5, label: 'Review dan kirim' },
];

function KirimWizardInner() {
  const { user } = useDashboard();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryKampanyeId = searchParams.get('kampanye');
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const [step, setStep] = useState(1);
  const [kampanye, setKampanye] = useState<CampaignState | null>(null);
  const [senders, setSenders] = useState<PengirimOpt[]>([]);
  const [templates, setTemplates] = useState<TemplateOpt[]>([]);
  const [dokumens, setDokumens] = useState<DokumenOpt[]>([]);
  const [sampleRecipients, setSampleRecipients] = useState<PreviewRecipient[]>([]);
  const [previewIdx, setPreviewIdx] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showSkippedModal, setShowSkippedModal] = useState(false);

  // Pilihan step 5
  const [testEmail, setTestEmail] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduleAt, setScheduleAt] = useState('');

  async function initWizard() {
    setLoading(true);
    setError('');
    try {
      let kid = queryKampanyeId;
      if (!kid) {
        const res = await fetch('/api/kampanye', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nama: 'Kampanye Email Baru' }),
        });
        if (!res.ok) throw new Error('Gagal menyiapkan draf kampanye');
        const created = await res.json();
        kid = created.kampanye.kampanye_id;
        router.replace(`/dashboard/kirim?kampanye=${kid}`);
      }

      const [kRes, pRes, tRes, dRes] = await Promise.all([
        fetch(`/api/kampanye/${kid}`),
        fetch('/api/pengirim'),
        fetch('/api/template-email'),
        fetch('/api/dokumen-siap'),
      ]);

      if (kRes.ok) {
        const kd = await kRes.json();
        setKampanye(kd.kampanye);
        setSampleRecipients(kd.contoh_penerima || []);
        setStep(Math.min(5, Math.max(1, kd.kampanye.langkah_terakhir || 1)));
        setTestEmail(kd.kampanye.email_uji_terakhir || user.email);
      }
      if (pRes.ok) {
        const pd = await pRes.json();
        setSenders(pd.pengirim || []);
      }
      if (tRes.ok) {
        const td = await tRes.json();
        setTemplates(td.templates || []);
      }
      if (dRes.ok) {
        const dd = await dRes.json();
        setDokumens(dd.dokumen || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat wizard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    initWizard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKampanyeId]);

  async function saveDraft(
    overrides?: Partial<CampaignState> & { pemetaan_kolom?: Record<string, string> },
    nextStep?: number
  ) {
    if (!kampanye) return false;
    setSaving(true);
    setError('');
    try {
      const merged = { ...kampanye, ...overrides };
      const res = await fetch(`/api/kampanye/${kampanye.kampanye_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_step',
          nama: merged.nama,
          langkah_terakhir: nextStep ?? step,
          pengirim_id: merged.pengirim_id,
          nama_tampil_pengirim: merged.nama_tampil_pengirim || '',
          balas_ke: merged.balas_ke || '',
          template_id: merged.template_id,
          subjek: merged.subjek || '',
          isi_teks: merged.isi_teks || '',
          pakai_dokumen: merged.pakai_dokumen,
          dokumen_id: merged.pakai_dokumen ? merged.dokumen_id : null,
          pola_nama_lampiran: merged.pola_nama_lampiran || 'Dokumen_{{nama}}.pdf',
          cara_kirim_dokumen: merged.cara_kirim_dokumen || 'lampiran',
          pemetaan_kolom: overrides?.pemetaan_kolom,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan draf');
        return false;
      }
      setKampanye((prev) => (prev ? { ...prev, ...data.kampanye, ...overrides } : prev));
      if (nextStep) setStep(nextStep);
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function handleFileUpload(file: File) {
    if (!kampanye) return;
    setUploading(true);
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/kampanye/${kampanye.kampanye_id}/impor`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal mengunggah file penerima');
        return;
      }
      const kRes = await fetch(`/api/kampanye/${kampanye.kampanye_id}`);
      if (kRes.ok) {
        const kd = await kRes.json();
        setKampanye(kd.kampanye);
        setSampleRecipients(kd.contoh_penerima || []);
      }
      setNotice(`File ${file.name} berhasil dibaca: ${data.total_valid} penerima siap dikirim.`);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownloadSampleCsv() {
    const csv =
      'email,nama_lengkap,no_sertifikat,instansi,tanggal\nsiti@rsu-contoh.id,Siti Rahmawati S.Kep,SERT/K3/014/XII/2026,RSU Contoh,Sabtu 10 Januari 2027\nbudi@klinik-contoh.id,Budi Santoso,SERT/K3/015/XII/2026,Klinik Sehat,Sabtu 10 Januari 2027\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'contoh_penerima.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function insertBodyToken(token: string) {
    if (!kampanye) return;
    const ta = bodyRef.current;
    const cur = kampanye.isi_teks || '';
    if (!ta) {
      setKampanye({ ...kampanye, isi_teks: `${cur}${token}` });
      return;
    }
    const start = ta.selectionStart ?? cur.length;
    const end = ta.selectionEnd ?? cur.length;
    const next = cur.slice(0, start) + token + cur.slice(end);
    setKampanye({ ...kampanye, isi_teks: next });
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  function wrapBodySelection(prefix: string, suffix: string, fallback: string) {
    if (!kampanye) return;
    const ta = bodyRef.current;
    const cur = kampanye.isi_teks || '';
    if (!ta) {
      setKampanye({ ...kampanye, isi_teks: `${cur}${prefix}${fallback}${suffix}` });
      return;
    }
    const start = ta.selectionStart ?? cur.length;
    const end = ta.selectionEnd ?? cur.length;
    const selected = cur.slice(start, end) || fallback;
    const next = cur.slice(0, start) + prefix + selected + suffix + cur.slice(end);
    setKampanye({ ...kampanye, isi_teks: next });
  }

  async function handleSendTest() {
    if (!kampanye) return;
    setSendingTest(true);
    setError('');
    setNotice('');
    try {
      await saveDraft();
      const res = await fetch(`/api/kampanye/${kampanye.kampanye_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_test', email_uji: testEmail }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Gagal mengirim email uji');
        return;
      }
      setKampanye({
        ...kampanye,
        email_uji_terakhir: d.email_uji,
        email_uji_dikirim_pada: new Date().toISOString(),
      });
      setNotice(
        d.simulated
          ? `Email uji berhasil disimulasikan ke ${d.email_uji}.`
          : `Email uji berhasil dikirim ke ${d.email_uji}.`
      );
    } finally {
      setSendingTest(false);
    }
  }

  async function handleLaunch() {
    if (!kampanye) return;
    if (scheduleMode === 'later' && !scheduleAt) {
      setError('Pilih tanggal dan jam kirim terjadwal terlebih dahulu');
      return;
    }
    setLaunching(true);
    setError('');
    try {
      await saveDraft(undefined, 5);
      const res = await fetch(`/api/kampanye/${kampanye.kampanye_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'launch',
          dijadwalkan_pada: scheduleMode === 'later' ? new Date(scheduleAt).toISOString() : null,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Gagal menjalankan kampanye');
        return;
      }
      router.push(`/dashboard/riwayat/${kampanye.kampanye_id}`);
    } finally {
      setLaunching(false);
    }
  }

  if (loading || !kampanye) {
    return <div className="text-sm text-stone-500">Menyiapkan halaman kirim email...</div>;
  }

  const activeSenders = senders.filter((s) => s.status === 'aktif');
  const selectedSender = senders.find((s) => s.pengirim_id === kampanye.pengirim_id) || null;
  const senderRemaining = selectedSender
    ? Math.max(0, selectedSender.kuota_harian - selectedSender.terpakai_hari_ini)
    : 0;
  const validRecipientsCount = kampanye.impor_jumlah_valid || kampanye.total_penerima || 0;
  const skippedCount =
    (kampanye.impor_jumlah_format_salah || 0) +
    (kampanye.impor_jumlah_duplikat || 0) +
    (kampanye.impor_jumlah_ditekan || 0);

  const mappedVariables = Array.from(
    new Set(
      Object.values(kampanye.impor_pemetaan_kolom || {}).filter(
        (v) => v && v !== 'email'
      )
    )
  );
  const availableVariables = mappedVariables.length > 0 ? mappedVariables : ['nama', 'nomor', 'instansi', 'tanggal'];

  const usedInEmail = Array.from(
    new Set([...extractVariables(kampanye.subjek || ''), ...extractVariables(kampanye.isi_teks || '')])
  );
  const missingEmailVars = usedInEmail.filter((v) => !availableVariables.includes(v));

  const previewTarget = sampleRecipients[previewIdx] || {
    nama: 'Siti Rahmawati, S.Kep',
    email: 'siti@rsu-contoh.id',
    data_variabel: {
      nama: 'Siti Rahmawati, S.Kep',
      nomor: 'SERT/K3/014/XII/2026',
      instansi: 'RSU Contoh',
      tanggal: 'Sabtu, 10 Januari 2027',
      kegiatan: kampanye.nama,
    },
  };
  const previewVars: Record<string, string> = {
    nama: previewTarget.nama,
    email: previewTarget.email,
    kegiatan: kampanye.nama,
    ...(previewTarget.data_variabel || {}),
  };

  const selectedDoc = dokumens.find((d) => d.dokumen_id === kampanye.dokumen_id) || null;

  return (
    <div className="max-w-6xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 flex-1 min-w-[260px]">
          <div className="text-xs text-stone-500">Kirim Email / Kampanye baru</div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={kampanye.nama}
              onChange={(e) => setKampanye({ ...kampanye, nama: e.target.value })}
              className="text-2xl font-bold text-stone-900 bg-transparent border-b border-transparent hover:border-stone-300 focus:border-[#0f766e] focus:outline-none px-0.5 py-0.5 min-w-[280px]"
            />
            <span className="rounded-full bg-stone-100 px-3 py-0.5 text-xs font-medium text-stone-600 capitalize">
              ● {kampanye.status}
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={() => saveDraft().then(() => setNotice('Draf kampanye disimpan.'))}
          className="rounded-xl border-[#e6e4dd] bg-white text-stone-700"
        >
          {saving ? 'Menyimpan...' : 'Simpan draf'}
        </Button>
      </div>

      {/* Stepper 5 Langkah */}
      <div className="rounded-2xl border border-[#e6e4dd] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {LANGKAH.map((l, idx) => {
            const done = step > l.num;
            const active = step === l.num;
            return (
              <div key={l.num} className="flex items-center gap-2 flex-1 min-w-[120px]">
                <button
                  type="button"
                  onClick={() => setStep(l.num)}
                  className="flex items-center gap-2 text-left group"
                >
                  <span
                    className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-semibold transition-colors ${
                      done
                        ? 'bg-[#0f766e] text-white'
                        : active
                        ? 'border-2 border-[#0f766e] text-[#0f766e] bg-[#eef7f5]'
                        : 'border border-stone-300 text-stone-400'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : l.num}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      active || done ? 'text-stone-900' : 'text-stone-400'
                    }`}
                  >
                    {l.label}
                  </span>
                </button>
                {idx < LANGKAH.length - 1 && (
                  <div
                    className={`hidden sm:block flex-1 h-[1.5px] mx-2 ${
                      step > l.num ? 'bg-[#0f766e]' : 'bg-stone-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Konten Utama + Sidebar Kanan */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-5">
          {/* LANGKAH 1: PENERIMA */}
          {step === 1 && (
            <>
              <div>
                <h2 className="text-lg font-bold text-stone-900">Siapa saja penerimanya?</h2>
                <p className="text-xs text-stone-500 mt-1">
                  Unggah file hasil export (Excel .xlsx atau CSV). Setiap baris adalah satu penerima, setiap kolom bisa dipakai sebagai variabel.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-[#b6d8d2] bg-[#f6fbfa] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-[#e6f4f1] text-[#0f766e] flex items-center justify-center">
                    <FileSpreadsheet className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {kampanye.impor_nama_file || 'Belum ada file diunggah'}
                    </div>
                    <div className="text-xs text-stone-500">
                      {kampanye.impor_nama_file
                        ? `${kampanye.impor_total_baris} baris, ${kampanye.impor_jumlah_kolom} kolom`
                        : 'Pilih file .xlsx atau .csv dengan header di baris pertama'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadSampleCsv}
                    className="rounded-lg border border-[#e6e4dd] bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
                  >
                    Unduh contoh CSV
                  </button>
                  <label className="cursor-pointer rounded-lg border border-[#e6e4dd] bg-white px-3.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50">
                    {uploading ? 'Membaca file...' : kampanye.impor_nama_file ? 'Ganti file' : 'Pilih file'}
                    <input
                      type="file"
                      accept=".xlsx,.csv"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFileUpload(f);
                      }}
                    />
                  </label>
                </div>
              </div>

              {kampanye.impor_nama_file && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl border border-[#eceae4] p-3.5">
                      <div className="text-xs text-stone-500">Email valid</div>
                      <div className="text-2xl font-bold text-[#0f766e] mt-0.5">
                        {validRecipientsCount}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#eceae4] p-3.5">
                      <div className="text-xs text-stone-500">Format salah</div>
                      <div className="text-2xl font-bold text-red-600 mt-0.5">
                        {kampanye.impor_jumlah_format_salah || 0}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#eceae4] p-3.5">
                      <div className="text-xs text-stone-500">Duplikat / ditekan</div>
                      <div className="text-2xl font-bold text-amber-700 mt-0.5">
                        {(kampanye.impor_jumlah_duplikat || 0) + (kampanye.impor_jumlah_ditekan || 0)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-stone-900 mb-2">
                      Pasangkan kolom file dengan variabel
                    </h3>
                    <div className="rounded-xl border border-[#eceae4] overflow-hidden">
                      <table className="w-full text-sm">
                        <thead className="bg-[#faf9f6] text-[11px] uppercase tracking-wider text-stone-400">
                          <tr>
                            <th className="py-2.5 px-3 text-left">Kolom di file</th>
                            <th className="py-2.5 px-3 text-left">Contoh isi</th>
                            <th className="py-2.5 px-3 text-left">Dipakai sebagai</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1efe9]">
                          {(kampanye.impor_kolom_header || []).map((col) => {
                            const sampleVal = kampanye.impor_contoh_baris?.[0]?.[col] || '-';
                            const mapped = kampanye.impor_pemetaan_kolom?.[col] ?? '';
                            return (
                              <tr key={col}>
                                <td className="py-2.5 px-3 font-medium text-stone-800">{col}</td>
                                <td className="py-2.5 px-3 text-xs text-stone-500 truncate max-w-[180px]">
                                  {sampleVal}
                                </td>
                                <td className="py-2.5 px-3">
                                  {mapped === 'email' ? (
                                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                      ● Alamat penerima
                                    </span>
                                  ) : (
                                    <select
                                      value={mapped}
                                      onChange={(e) => {
                                        const nextMap = {
                                          ...(kampanye.impor_pemetaan_kolom || {}),
                                          [col]: e.target.value,
                                        };
                                        setKampanye({ ...kampanye, impor_pemetaan_kolom: nextMap });
                                      }}
                                      className="rounded-lg border border-[#e6e4dd] bg-white px-2.5 py-1 text-xs text-stone-700"
                                    >
                                      <option value="">Tidak dipakai</option>
                                      <option value="nama">{`{{nama}}`}</option>
                                      <option value="nomor">{`{{nomor}}`}</option>
                                      <option value="instansi">{`{{instansi}}`}</option>
                                      <option value="tanggal">{`{{tanggal}}`}</option>
                                      <option value={col}>{`{{${col}}}`}</option>
                                    </select>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {skippedCount > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                      <strong>{skippedCount} baris akan dilewati</strong> karena format email salah, duplikat, atau masuk daftar tekan.{' '}
                      <button
                        type="button"
                        onClick={() => setShowSkippedModal(true)}
                        className="underline font-semibold"
                      >
                        Lihat daftar baris dilewati
                      </button>
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-between pt-2">
                <Link
                  href="/dashboard/riwayat"
                  className="rounded-xl border border-[#e6e4dd] px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                >
                  Kembali
                </Link>
                <Button
                  type="button"
                  disabled={validRecipientsCount === 0 || saving}
                  onClick={() =>
                    saveDraft({ pemetaan_kolom: kampanye.impor_pemetaan_kolom }, 2)
                  }
                  className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  Lanjut: pilih pengirim <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </div>
            </>
          )}

          {/* LANGKAH 2: PENGIRIM */}
          {step === 2 && (
            <>
              <div>
                <h2 className="text-lg font-bold text-stone-900">Dari email mana surat ini dikirim?</h2>
                <p className="text-xs text-stone-500 mt-1">
                  Penerima akan melihat alamat ini sebagai pengirim. Sisa kuota dihitung per hari, jadi pilih akun yang cukup untuk jumlah penerima Anda.
                </p>
              </div>

              <div className="space-y-3">
                {activeSenders.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    Belum ada pengirim yang aktif dan terverifikasi.{' '}
                    <Link href="/dashboard/pengirim" className="font-semibold underline">
                      Atur pengirim dulu
                    </Link>
                  </div>
                ) : (
                  activeSenders.map((s) => {
                    const selected = kampanye.pengirim_id === s.pengirim_id;
                    const sisa = Math.max(0, s.kuota_harian - s.terpakai_hari_ini);
                    const pct = s.kuota_harian > 0 ? Math.min(100, Math.round((s.terpakai_hari_ini / s.kuota_harian) * 100)) : 0;
                    const insufficient = sisa < validRecipientsCount;
                    return (
                      <button
                        key={s.pengirim_id}
                        type="button"
                        onClick={() =>
                          setKampanye({
                            ...kampanye,
                            pengirim_id: s.pengirim_id,
                            nama_tampil_pengirim: kampanye.nama_tampil_pengirim || s.nama_tampil,
                          })
                        }
                        className={`w-full text-left rounded-xl border p-4 transition-colors ${
                          selected
                            ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                            : 'border-[#e6e4dd] bg-white hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-lg bg-[#e6f4f1] text-[#0f766e] flex items-center justify-center shrink-0">
                              <Mail className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-stone-900">{s.email}</span>
                                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600">
                                  {s.jenis === 'smtp' ? 'SMTP domain sendiri' : s.jenis}
                                </span>
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                  ● Terverifikasi
                                </span>
                              </div>
                              <div className="text-xs text-stone-500 mt-1">
                                Terpakai hari ini {s.terpakai_hari_ini} dari {s.kuota_harian} · Sisa {sisa}
                              </div>
                            </div>
                          </div>
                          {selected && (
                            <span className="h-6 w-6 rounded-full bg-[#0f766e] text-white flex items-center justify-center">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 rounded-full bg-stone-100 mt-3 overflow-hidden">
                          <div
                            className={`h-full ${insufficient ? 'bg-amber-600' : 'bg-[#0f766e]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {insufficient && (
                          <div className="text-xs font-medium text-amber-800 mt-2">
                            Kuota hari ini tidak cukup untuk {validRecipientsCount} penerima. Sisanya akan dijeda dan dikirim otomatis besok.
                          </div>
                        )}
                      </button>
                    );
                  })
                )}

                <Link
                  href="/dashboard/pengirim"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0f766e] hover:underline pt-1"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah pengirim baru
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <Label className="text-xs">Nama yang tampil di kotak masuk</Label>
                  <Input
                    value={kampanye.nama_tampil_pengirim || ''}
                    onChange={(e) =>
                      setKampanye({ ...kampanye, nama_tampil_pengirim: e.target.value })
                    }
                    placeholder="Klinik Contoh, Seminar K3"
                  />
                </div>
                <div>
                  <Label className="text-xs">Balasan masuk ke (opsional)</Label>
                  <Input
                    type="email"
                    value={kampanye.balas_ke || ''}
                    onChange={(e) => setKampanye({ ...kampanye, balas_ke: e.target.value })}
                    placeholder="seminar@klinikcontoh.id"
                  />
                </div>
              </div>

              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  disabled={!kampanye.pengirim_id || saving}
                  onClick={() => saveDraft(undefined, 3)}
                  className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  Lanjut: isi email <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </div>
            </>
          )}

          {/* LANGKAH 3: ISI EMAIL (TANPA HTML) */}
          {step === 3 && (
            <>
              <div>
                <h2 className="text-lg font-bold text-stone-900">Apa isi emailnya?</h2>
                <p className="text-xs text-stone-500 mt-1">
                  Tulis sendiri atau mulai dari template. Sisipkan variabel supaya tiap penerima mendapat sapaan dan data miliknya.
                </p>
              </div>

              <div>
                <Label className="text-xs">Mulai dari template</Label>
                <select
                  value={kampanye.template_id || ''}
                  onChange={(e) => {
                    const tid = e.target.value;
                    const tmpl = templates.find((t) => t.template_id === tid);
                    if (tmpl) {
                      setKampanye({
                        ...kampanye,
                        template_id: tmpl.template_id,
                        subjek: tmpl.subjek,
                        isi_teks: tmpl.isi_teks,
                        dokumen_id: tmpl.dokumen_id || kampanye.dokumen_id,
                        pakai_dokumen: Boolean(tmpl.dokumen_id || kampanye.pakai_dokumen),
                      });
                    } else {
                      setKampanye({ ...kampanye, template_id: null });
                    }
                  }}
                  className="w-full h-10 rounded-xl border border-[#e6e4dd] bg-white px-3 text-sm mt-1"
                >
                  <option value="">Tulis dari awal (tanpa template)</option>
                  {templates.map((t) => (
                    <option key={t.template_id} value={t.template_id}>
                      {t.nama}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <Label className="text-xs">Subjek email</Label>
                <Input
                  value={kampanye.subjek || ''}
                  onChange={(e) => setKampanye({ ...kampanye, subjek: e.target.value })}
                  placeholder="Undangan Seminar Kesehatan Kerja untuk {{nama}}"
                  className="mt-1 rounded-xl"
                />
              </div>

              <div>
                <Label className="text-xs">Isi email</Label>
                <div className="mt-1 rounded-xl border border-[#e6e4dd] overflow-hidden">
                  {/* Toolbar pemformatan visual tanpa tag HTML */}
                  <div className="flex flex-wrap items-center gap-1 border-b border-[#eceae4] bg-[#faf9f6] px-2.5 py-2 text-xs text-stone-700">
                    <button
                      type="button"
                      title="Tebal"
                      onClick={() => wrapBodySelection('**', '**', 'teks tebal')}
                      className="rounded px-2 py-1 hover:bg-stone-200/70 font-bold"
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Miring"
                      onClick={() => wrapBodySelection('_', '_', 'teks miring')}
                      className="rounded px-2 py-1 hover:bg-stone-200/70"
                    >
                      <Italic className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Garis bawah"
                      onClick={() => wrapBodySelection('~', '~', 'teks')}
                      className="rounded px-2 py-1 hover:bg-stone-200/70"
                    >
                      <Underline className="h-3.5 w-3.5" />
                    </button>
                    <span className="mx-1 h-4 w-px bg-stone-300" />
                    <button
                      type="button"
                      onClick={() =>
                        insertBodyToken('\n[Buka tautan](https://contoh.id)')
                      }
                      className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-stone-200/70"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Tautan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => insertBodyToken('\n- Poin pertama\n- Poin kedua')}
                      className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-stone-200/70"
                    >
                      <List className="h-3.5 w-3.5" />
                      <span>Daftar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        insertBodyToken('\n[Tombol: Konfirmasi Kehadiran](https://contoh.id)')
                      }
                      className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-stone-200/70"
                    >
                      <MousePointerClick className="h-3.5 w-3.5" />
                      <span>Tombol</span>
                    </button>
                  </div>
                  <textarea
                    ref={bodyRef}
                    rows={10}
                    value={kampanye.isi_teks || ''}
                    onChange={(e) => setKampanye({ ...kampanye, isi_teks: e.target.value })}
                    placeholder="Yth. {{nama}},&#10;&#10;Tulis pesan Anda di sini..."
                    className="w-full p-3.5 text-sm text-stone-900 focus:outline-none resize-y"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-stone-600 mb-2">
                  Klik untuk menyisipkan variabel
                </div>
                <div className="flex flex-wrap gap-2">
                  {availableVariables.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertBodyToken(`{{${v}}}`)}
                      className="rounded-lg border border-[#e6e4dd] bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-[#e6f4f1] hover:text-[#0f5a53]"
                    >
                      {`{{${v}}}`}
                    </button>
                  ))}
                </div>
              </div>

              {missingEmailVars.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
                  Semua variabel di email ini tersedia di data penerima.
                </div>
              ) : (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  Variabel berikut belum terpetakan di file penerima:{' '}
                  <strong>{missingEmailVars.join(', ')}</strong>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  disabled={!kampanye.subjek?.trim() || !kampanye.isi_teks?.trim() || saving}
                  onClick={() => saveDraft(undefined, 4)}
                  className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  Lanjut: dokumen <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </div>
            </>
          )}

          {/* LANGKAH 4: DOKUMEN */}
          {step === 4 && (
            <>
              <div>
                <h2 className="text-lg font-bold text-stone-900">Perlu melampirkan dokumen?</h2>
                <p className="text-xs text-stone-500 mt-1">
                  Sertifikat, surat, atau kartu peserta bisa dibuat otomatis untuk tiap penerima dan dikirim bersama email.
                </p>
              </div>

              <div className="space-y-3">
                <label
                  className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer ${
                    !kampanye.pakai_dokumen
                      ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                      : 'border-[#e6e4dd]'
                  }`}
                >
                  <input
                    type="radio"
                    checked={!kampanye.pakai_dokumen}
                    onChange={() => setKampanye({ ...kampanye, pakai_dokumen: false })}
                    className="mt-1 accent-[#0f766e]"
                  />
                  <div>
                    <div className="font-semibold text-sm text-stone-900">Tanpa dokumen</div>
                    <div className="text-xs text-stone-500">Hanya email, tanpa lampiran.</div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer ${
                    kampanye.pakai_dokumen
                      ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                      : 'border-[#e6e4dd]'
                  }`}
                >
                  <input
                    type="radio"
                    checked={kampanye.pakai_dokumen}
                    onChange={() => setKampanye({ ...kampanye, pakai_dokumen: true })}
                    className="mt-1 accent-[#0f766e]"
                  />
                  <div>
                    <div className="font-semibold text-sm text-stone-900">
                      Buat dokumen untuk tiap penerima
                    </div>
                    <div className="text-xs text-stone-500">
                      Pilih dokumen dari menu Dokumen. Sistem mengisi variabelnya otomatis dari file penerima.
                    </div>
                  </div>
                </label>
              </div>

              {kampanye.pakai_dokumen && (
                <div className="space-y-4 pt-1">
                  <div>
                    <div className="text-xs font-semibold text-stone-700 mb-2">Pilih dokumen</div>
                    <div className="space-y-2.5">
                      {dokumens.map((doc) => {
                        const selected = kampanye.dokumen_id === doc.dokumen_id;
                        const missingVars = (doc.variabel_kunci || []).filter(
                          (k) => !availableVariables.includes(k)
                        );
                        return (
                          <button
                            key={doc.dokumen_id}
                            type="button"
                            onClick={() =>
                              setKampanye({ ...kampanye, dokumen_id: doc.dokumen_id })
                            }
                            className={`w-full text-left rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                              selected
                                ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                                : 'border-[#e6e4dd] hover:bg-stone-50'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span className="h-9 w-9 rounded-lg border border-[#e6e4dd] bg-white flex items-center justify-center text-[11px] font-bold text-stone-600">
                                {doc.jenis === 'desain_bebas' ? 'PDF' : 'DOC'}
                              </span>
                              <div>
                                <div className="font-semibold text-sm text-stone-900">
                                  {doc.nama}
                                </div>
                                <div className="text-xs text-stone-500">
                                  {doc.jenis === 'desain_bebas' ? 'Desain bebas' : 'Template Word'},{' '}
                                  {doc.variabel_kunci?.length || 0} variabel
                                  {doc.punya_qr ? ', QR verifikasi' : ''}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                missingVars.length === 0
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {missingVars.length === 0
                                ? '● Siap'
                                : `● ${missingVars.length} variabel belum cocok`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Nama file lampiran</Label>
                      <Input
                        value={kampanye.pola_nama_lampiran || 'Dokumen_{{nama}}.pdf'}
                        onChange={(e) =>
                          setKampanye({ ...kampanye, pola_nama_lampiran: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Cara mengirim</Label>
                      <select
                        value={kampanye.cara_kirim_dokumen || 'lampiran'}
                        onChange={(e) =>
                          setKampanye({
                            ...kampanye,
                            cara_kirim_dokumen: e.target.value as 'lampiran' | 'tautan',
                          })
                        }
                        className="w-full h-10 rounded-md border border-[#e6e4dd] bg-white px-3 text-sm"
                      >
                        <option value="lampiran">Lampirkan PDF di email</option>
                        <option value="tautan">Kirim tautan unduh</option>
                      </select>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#eef7f5] px-4 py-3 text-xs text-stone-700">
                    <strong>Saran:</strong> untuk lebih dari 1.000 penerima, pakai tautan unduh agar email tetap ringan dan tidak masuk spam.
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(3)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  disabled={(kampanye.pakai_dokumen && !kampanye.dokumen_id) || saving}
                  onClick={() => saveDraft(undefined, 5)}
                  className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  Lanjut: review <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </div>
            </>
          )}

          {/* LANGKAH 5: REVIEW & KIRIM */}
          {step === 5 && (
            <>
              <div>
                <h2 className="text-lg font-bold text-stone-900">Periksa dulu sebelum dikirim</h2>
                <p className="text-xs text-stone-500 mt-1">
                  Pastikan semuanya benar. Setelah dikirim, email tidak bisa ditarik kembali.
                </p>
              </div>

              <div className="divide-y divide-[#f1efe9] rounded-xl border border-[#eceae4] px-4">
                <div className="py-3 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {validRecipientsCount} penerima siap
                    </div>
                    <div className="text-xs text-stone-500">
                      {skippedCount > 0
                        ? `${skippedCount} baris dilewati karena format email salah, duplikat, atau daftar tekan.`
                        : 'Semua baris valid dan siap dikirim.'}
                    </div>
                  </div>
                </div>

                <div className="py-3 flex items-start gap-3">
                  {selectedSender?.status === 'aktif' ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {selectedSender?.status === 'aktif'
                        ? 'Pengirim terverifikasi'
                        : 'Pengirim belum siap'}
                    </div>
                    <div className="text-xs text-stone-500">
                      {selectedSender
                        ? `${selectedSender.email}, sisa kuota hari ini ${senderRemaining}.`
                        : 'Silakan pilih pengirim di langkah 2.'}
                    </div>
                  </div>
                </div>

                <div className="py-3 flex items-start gap-3">
                  {missingEmailVars.length === 0 ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {missingEmailVars.length === 0
                        ? 'Semua variabel cocok'
                        : 'Ada variabel belum cocok'}
                    </div>
                    <div className="text-xs text-stone-500">
                      {usedInEmail.length > 0
                        ? `Variabel dipakai: ${usedInEmail.join(', ')}`
                        : 'Tidak memakai variabel tambahan.'}
                    </div>
                  </div>
                </div>

                <div className="py-3 flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {kampanye.pakai_dokumen && selectedDoc
                        ? 'Dokumen siap dibuat'
                        : 'Tanpa lampiran dokumen'}
                    </div>
                    <div className="text-xs text-stone-500">
                      {kampanye.pakai_dokumen && selectedDoc
                        ? `${selectedDoc.nama}, ${validRecipientsCount} file PDF (${kampanye.cara_kirim_dokumen === 'tautan' ? 'tautan unduh' : 'lampiran email'}).`
                        : 'Email dikirim tanpa file lampiran.'}
                    </div>
                  </div>
                </div>

                <div className="py-3 flex items-start gap-3">
                  {kampanye.email_uji_dikirim_pada ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-sm font-semibold text-stone-900">
                      {kampanye.email_uji_dikirim_pada
                        ? `Email uji sudah dikirim ke ${kampanye.email_uji_terakhir}`
                        : 'Belum ada email uji'}
                    </div>
                    <div className="text-xs text-stone-500">
                      Disarankan kirim ke diri sendiri dulu untuk memeriksa tampilan.
                    </div>
                  </div>
                </div>
              </div>

              {/* Kirim email uji */}
              <div className="rounded-xl border border-[#eceae4] bg-[#faf9f6] p-4 space-y-2">
                <Label className="text-xs">Kirim email uji ke</Label>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    className="bg-white"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={sendingTest || !testEmail}
                    onClick={handleSendTest}
                    className="shrink-0 bg-white border-[#e6e4dd]"
                  >
                    {sendingTest ? 'Mengirim...' : 'Kirim email uji'}
                  </Button>
                </div>
              </div>

              {/* Kapan dikirim */}
              <div className="space-y-2.5">
                <div className="text-sm font-semibold text-stone-900">Kapan dikirim?</div>
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer ${
                    scheduleMode === 'now'
                      ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                      : 'border-[#e6e4dd]'
                  }`}
                >
                  <input
                    type="radio"
                    checked={scheduleMode === 'now'}
                    onChange={() => setScheduleMode('now')}
                    className="mt-1 accent-[#0f766e]"
                  />
                  <div>
                    <div className="text-sm font-semibold text-stone-900">Kirim sekarang</div>
                    <div className="text-xs text-stone-500">
                      Dengan jeda {selectedSender?.jeda_detik || 3} detik antar email.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer ${
                    scheduleMode === 'later'
                      ? 'border-2 border-[#0f766e] bg-[#f7fbfa]'
                      : 'border-[#e6e4dd]'
                  }`}
                >
                  <input
                    type="radio"
                    checked={scheduleMode === 'later'}
                    onChange={() => setScheduleMode('later')}
                    className="mt-1 accent-[#0f766e]"
                  />
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-stone-900">Jadwalkan</div>
                    <div className="text-xs text-stone-500">Pilih tanggal dan jam kirim.</div>
                    {scheduleMode === 'later' && (
                      <Input
                        type="datetime-local"
                        value={scheduleAt}
                        onChange={(e) => setScheduleAt(e.target.value)}
                        className="mt-2 max-w-xs bg-white"
                      />
                    )}
                  </div>
                </label>
              </div>

              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(4)}>
                  Kembali
                </Button>
                <Button
                  type="button"
                  disabled={launching || validRecipientsCount === 0 || !selectedSender}
                  onClick={handleLaunch}
                  className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white px-5"
                >
                  {launching
                    ? 'Memproses...'
                    : scheduleMode === 'later'
                    ? 'Jadwalkan kampanye'
                    : `Kirim ke ${validRecipientsCount} penerima`}
                </Button>
              </div>
            </>
          )}
        </div>

        {/* PANEL KANAN: KONTEKSTUAL PER LANGKAH */}
        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-4">
          {step === 3 ? (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-stone-900">Pratinjau</h3>
                <span className="text-xs text-stone-500 truncate max-w-[160px]">
                  Penerima: {previewTarget.nama}
                </span>
              </div>

              <div className="rounded-xl border border-[#eceae4] bg-[#faf9f6] p-4 space-y-2 text-xs">
                <div className="text-stone-500">
                  Dari:{' '}
                  <span className="text-stone-800 font-medium">
                    {kampanye.nama_tampil_pengirim || selectedSender?.nama_tampil || 'Pengirim'} &lt;
                    {selectedSender?.email || 'belum dipilih'}&gt;
                  </span>
                </div>
                <div className="text-stone-500">
                  Kepada: <span className="text-stone-800">{previewTarget.email}</span>
                </div>
                <div className="font-bold text-sm text-stone-900 pt-1 border-t border-[#eceae4]">
                  {renderVariables(kampanye.subjek || '(Subjek belum diisi)', previewVars)}
                </div>
                <div className="pt-2 text-xs text-stone-700 whitespace-pre-line leading-relaxed">
                  {renderVariables(kampanye.isi_teks || '(Isi email masih kosong)', previewVars)}
                </div>
              </div>

              {sampleRecipients.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPreviewIdx((i) => (i + 1) % sampleRecipients.length)}
                  className="w-full rounded-xl border-[#e6e4dd]"
                >
                  Ganti penerima pratinjau
                </Button>
              )}
            </>
          ) : step === 4 ? (
            <>
              <h3 className="text-base font-semibold text-stone-900">Pratinjau dokumen</h3>
              {kampanye.pakai_dokumen && selectedDoc ? (
                <>
                  <div className="rounded-xl border border-[#eceae4] bg-[#faf6ec] p-5 text-center space-y-2">
                    <div className="text-[11px] font-bold tracking-widest text-[#0f766e]">
                      {selectedDoc.tata_letak?.judul || 'SERTIFIKAT'}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {selectedDoc.tata_letak?.subjudul || 'diberikan kepada'}
                    </div>
                    <div className="text-base font-bold text-stone-900">
                      {previewTarget.nama}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      {renderVariables(
                        selectedDoc.tata_letak?.keterangan || `sebagai peserta ${kampanye.nama}`,
                        previewVars
                      )}
                    </div>
                    {selectedDoc.punya_qr && (
                      <div className="pt-2 flex justify-center">
                        <QrCode className="h-9 w-9 text-stone-800" />
                      </div>
                    )}
                    <div className="text-[10px] text-stone-400">
                      {previewVars.nomor || 'DOC/001/2026'}
                    </div>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-stone-500">Variabel dipakai</span>
                      <span className="font-semibold text-stone-900">
                        {selectedDoc.variabel_kunci?.length || 0} variabel
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-stone-500">Keluaran</span>
                      <span className="font-semibold text-stone-900">PDF otomatis</span>
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-xs text-stone-500">
                  Pilih &ldquo;Buat dokumen untuk tiap penerima&rdquo; untuk melampirkan PDF personal.
                </p>
              )}
            </>
          ) : (
            <>
              <h3 className="text-base font-semibold text-stone-900">Ringkasan kampanye</h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Nama kampanye</span>
                  <span className="font-semibold text-stone-900 text-right">{kampanye.nama}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Penerima di file</span>
                  <span className="font-semibold text-stone-900">{kampanye.impor_total_baris || 0}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Siap dikirim</span>
                  <span className="font-semibold text-[#0f766e]">{validRecipientsCount}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Dilewati</span>
                  <span className="font-semibold text-stone-900">{skippedCount}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Pengirim</span>
                  <span className="font-semibold text-stone-900 text-right">
                    {selectedSender ? selectedSender.email : 'Belum dipilih'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-stone-500">Lampiran</span>
                  <span className="font-semibold text-stone-900 text-right">
                    {kampanye.pakai_dokumen && selectedDoc ? selectedDoc.nama : 'Tanpa dokumen'}
                  </span>
                </div>
                {step === 5 && (
                  <div className="flex justify-between gap-2">
                    <span className="text-stone-500">Waktu</span>
                    <span className="font-semibold text-stone-900">
                      {scheduleMode === 'later' ? 'Terjadwal' : 'Sekarang'}
                    </span>
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-[#eef7f5] px-3.5 py-3 text-xs text-stone-700 leading-relaxed">
                {step === 1 && (
                  <>
                    <strong>Tips:</strong> simpan file sebagai .xlsx atau .csv dengan baris pertama berisi nama kolom.
                  </>
                )}
                {step === 2 && (
                  <>
                    <strong>Tips:</strong> di langkah terakhir Anda bisa mengirim email uji ke diri sendiri sebelum mengirim ke semua penerima.
                  </>
                )}
                {step === 5 && (
                  <>
                    Setelah dikirim, Anda bisa memantau progres, kegagalan, dan percobaan ulang di menu <strong>Riwayat</strong>.
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Baris Dilewati */}
      {showSkippedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-[#e6e4dd] max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-stone-900">Baris yang dilewati</h3>
              <button
                type="button"
                onClick={() => setShowSkippedModal(false)}
                className="text-xs text-stone-500 hover:text-stone-800"
              >
                Tutup
              </button>
            </div>
            <div className="divide-y divide-[#f1efe9] text-xs">
              {(kampanye.impor_baris_dilewati || []).map((row, idx) => (
                <div key={idx} className="py-2 flex justify-between gap-3">
                  <div>
                    <span className="font-medium text-stone-800">Baris {row.baris}:</span>{' '}
                    <span className="text-stone-600">{row.email}</span>
                  </div>
                  <span className="text-amber-800 font-medium">{row.alasan}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function KirimEmailPage() {
  return (
    <Suspense fallback={<div className="text-sm text-stone-500">Memuat halaman kirim...</div>}>
      <KirimWizardInner />
    </Suspense>
  );
}
