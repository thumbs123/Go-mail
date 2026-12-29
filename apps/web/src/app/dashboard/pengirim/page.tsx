'use client';

import { useEffect, useState, FormEvent } from 'react';
import { Lock, CheckCircle2, AlertCircle, Mail, Plus, RefreshCw } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';
import { cekIzin } from '@/lib/rbac';

interface PengirimRow {
  pengirim_id: string;
  email: string;
  nama_tampil: string;
  jenis: string;
  status: string;
  kuota_harian: number;
  jeda_detik: number;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_secure: boolean | null;
  smtp_user: string | null;
  terpakai_hari_ini: number;
}

interface DomainDns {
  domain_utama: string | null;
  spf_valid: boolean;
  dkim_valid: boolean;
  dmarc_valid: boolean;
  dns_dicek_pada: string | null;
}

export default function PengirimPage() {
  const { user } = useDashboard();
  const canManage = cekIzin(user.peran, 'pengirim', 'kelola');

  const [senders, setSenders] = useState<PengirimRow[]>([]);
  const [domain, setDomain] = useState<DomainDns | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Modal Tambah/Ubah SMTP
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PengirimRow | null>(null);
  const [email, setEmail] = useState('');
  const [namaTampil, setNamaTampil] = useState('');
  const [kuota, setKuota] = useState('1000');
  const [jeda, setJeda] = useState('3');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal Verifikasi Email Uji
  const [verifyTarget, setVerifyTarget] = useState<PengirimRow | null>(null);
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [checkingDns, setCheckingDns] = useState(false);
  const [domainInput, setDomainInput] = useState('');

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch('/api/pengirim');
      if (res.ok) {
        const d = await res.json();
        setSenders(d.pengirim || []);
        setDomain(d.domain || null);
        setDomainInput(d.domain?.domain_utama || '');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    setVerifyEmail(user.email);
  }, [user.email]);

  function openCreateModal() {
    setEditing(null);
    setEmail('');
    setNamaTampil('');
    setKuota('1000');
    setJeda('3');
    setSmtpHost('');
    setSmtpPort('587');
    setSmtpSecure(false);
    setSmtpUser('');
    setSmtpPassword('');
    setError('');
    setShowModal(true);
  }

  function openEditModal(row: PengirimRow) {
    setEditing(row);
    setEmail(row.email);
    setNamaTampil(row.nama_tampil);
    setKuota(String(row.kuota_harian));
    setJeda(String(row.jeda_detik));
    setSmtpHost(row.smtp_host || '');
    setSmtpPort(String(row.smtp_port || 587));
    setSmtpSecure(Boolean(row.smtp_secure));
    setSmtpUser(row.smtp_user || row.email);
    setSmtpPassword('');
    setError('');
    setShowModal(true);
  }

  async function handleSaveSender(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/pengirim', {
        method: editing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editing
            ? {
                action: 'update',
                pengirim_id: editing.pengirim_id,
                nama_tampil: namaTampil,
                kuota_harian: Number(kuota),
                jeda_detik: Number(jeda),
                smtp_host: smtpHost,
                smtp_port: Number(smtpPort),
                smtp_secure: smtpSecure,
                smtp_user: smtpUser,
                smtp_password: smtpPassword || undefined,
              }
            : {
                email,
                nama_tampil: namaTampil,
                jenis: 'smtp',
                kuota_harian: Number(kuota),
                jeda_detik: Number(jeda),
                smtp_host: smtpHost,
                smtp_port: Number(smtpPort),
                smtp_secure: smtpSecure,
                smtp_user: smtpUser,
                smtp_password: smtpPassword,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan pengirim');
        return;
      }
      setShowModal(false);
      setNotice(
        editing
          ? 'Pengaturan pengirim berhasil diperbarui.'
          : 'Pengirim baru disimpan. Kirim email uji untuk mengaktifkan.'
      );
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (!verifyTarget) return;
    setVerifying(true);
    setError('');
    try {
      const res = await fetch('/api/pengirim', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          pengirim_id: verifyTarget.pengirim_id,
          email_uji: verifyEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Verifikasi gagal');
        return;
      }
      setVerifyTarget(null);
      setNotice(
        data.simulated
          ? `Pengirim ${verifyTarget.email} terverifikasi (mode simulasi ke ${data.targetEmail}).`
          : `Email uji terkirim ke ${data.targetEmail}. Pengirim ${verifyTarget.email} kini aktif.`
      );
      await loadData();
    } finally {
      setVerifying(false);
    }
  }

  async function handleCheckDns() {
    setCheckingDns(true);
    setError('');
    try {
      const res = await fetch('/api/pengirim', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_dns',
          domain: domainInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal memeriksa DNS domain');
        return;
      }
      setDomain(data);
      setNotice(`Pengecekan domain ${data.domain_utama} selesai.`);
    } finally {
      setCheckingDns(false);
    }
  }

  function statusBadge(status: string) {
    if (status === 'aktif') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Aktif
        </span>
      );
    }
    if (status === 'belum_diverifikasi') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Belum diverifikasi
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
        Hubungkan ulang
      </span>
    );
  }

  function jenisLabel(jenis: string) {
    if (jenis === 'google_workspace') return 'Google Workspace';
    if (jenis === 'gmail_pribadi') return 'Gmail pribadi';
    return 'SMTP domain sendiri';
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Email pengirim</h1>
          <p className="text-sm text-stone-500">
            Daftarkan akun email yang dipakai untuk mengirim. Setiap pengirim punya batas kirim harian sendiri.
          </p>
        </div>
        {canManage && (
          <Button
            onClick={openCreateModal}
            className="bg-[#0f766e] hover:bg-[#0d5f59] text-white rounded-xl"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Tambah pengirim
          </Button>
        )}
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white p-5">
          {loading ? (
            <p className="text-sm text-stone-500">Memuat daftar pengirim...</p>
          ) : senders.length === 0 ? (
            <p className="text-sm text-stone-500 py-8 text-center">
              Belum ada pengirim terdaftar. Tambahkan pengirim SMTP di bawah.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#eceae4] text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    <th className="pb-2.5">Pengirim</th>
                    <th className="pb-2.5">Jenis</th>
                    <th className="pb-2.5">Status</th>
                    <th className="pb-2.5">Kuota hari ini</th>
                    <th className="pb-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1efe9]">
                  {senders.map((s) => {
                    const pct = s.kuota_harian > 0 ? Math.min(100, Math.round((s.terpakai_hari_ini / s.kuota_harian) * 100)) : 0;
                    const nearFull = pct >= 85;
                    return (
                      <tr key={s.pengirim_id}>
                        <td className="py-3.5 pr-3">
                          <div className="font-semibold text-stone-900">{s.email}</div>
                          <div className="text-xs text-stone-500">{s.nama_tampil}</div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs text-stone-600">{jenisLabel(s.jenis)}</td>
                        <td className="py-3.5 pr-3">{statusBadge(s.status)}</td>
                        <td className="py-3.5 pr-3 min-w-[130px]">
                          {s.status === 'aktif' ? (
                            <>
                              <div className={`text-xs mb-1 ${nearFull ? 'font-semibold text-amber-700' : 'text-stone-700'}`}>
                                {s.terpakai_hari_ini.toLocaleString('id-ID')} dari {s.kuota_harian.toLocaleString('id-ID')}
                              </div>
                              <div className="h-1.5 w-28 rounded-full bg-stone-100 overflow-hidden">
                                <div
                                  className={`h-full ${nearFull ? 'bg-amber-600' : 'bg-[#0f766e]'}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-stone-400">Belum bisa dipakai</span>
                          )}
                        </td>
                        <td className="py-3.5 text-right">
                          {canManage &&
                            (s.status === 'belum_diverifikasi' ? (
                              <button
                                type="button"
                                onClick={() => setVerifyTarget(s)}
                                className="rounded-lg bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0d5f59]"
                              >
                                Verifikasi
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditModal(s)}
                                className="rounded-lg border border-[#e6e4dd] px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                              >
                                Atur
                              </button>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Kartu Pengecekan Domain */}
        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Pengecekan domain</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              {domain?.domain_utama || 'Belum ada domain'}{' '}
              {domain?.dns_dicek_pada
                ? `· dicek ${new Date(domain.dns_dicek_pada).toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
            </p>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-2.5">
              {domain?.spf_valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              )}
              <span className="text-stone-700">
                <strong>SPF</strong> {domain?.spf_valid ? 'sudah benar' : 'belum terdeteksi'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {domain?.dkim_valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              )}
              <span className="text-stone-700">
                <strong>DKIM</strong> {domain?.dkim_valid ? 'sudah benar' : 'belum terdeteksi'}
              </span>
            </div>

            <div className="flex items-start gap-2.5">
              {domain?.dmarc_valid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              )}
              <div className="text-stone-700 text-xs leading-relaxed">
                <strong>DMARC</strong>{' '}
                {domain?.dmarc_valid
                  ? 'sudah benar'
                  : 'belum diatur. Tanpa ini, email massal lebih mudah masuk spam.'}
              </div>
            </div>
          </div>

          {canManage && (
            <div className="pt-2 space-y-2">
              <Input
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
                placeholder="domainanda.id"
                className="h-9 text-xs border-[#e6e4dd]"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleCheckDns}
                disabled={checkingDns}
                className="w-full rounded-xl border-[#e6e4dd] text-stone-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${checkingDns ? 'animate-spin' : ''}`} />
                {checkingDns ? 'Memeriksa...' : 'Cek ulang'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Tambah pengirim baru */}
      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-stone-900">Tambah pengirim baru</h2>
          <p className="text-xs text-stone-500">
            Pilih jenis akun email Anda. Kami akan mengirim email uji sebelum pengirim bisa dipakai.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[#e6e4dd] p-4 flex flex-col justify-between">
            <div>
              <h3 className="font-semibold text-stone-900 mb-1">Gmail pribadi</h3>
              <p className="text-xs text-stone-500 leading-relaxed mb-4">
                Untuk volume kecil (sekitar 500 penerima/hari). Integrasi masuk Google OAuth dijadwalkan tahap lanjutan.
              </p>
            </div>
            <button
              type="button"
              disabled
              className="w-full rounded-xl bg-stone-100 py-2 text-xs font-medium text-stone-500 cursor-not-allowed"
            >
              OAuth Google (Tahap Lanjutan)
            </button>
          </div>

          <div className="rounded-xl border border-[#e6e4dd] p-4 flex flex-col justify-between">
            <div>
              <h3 className="font-semibold text-stone-900 mb-1">Google Workspace</h3>
              <p className="text-xs text-stone-500 leading-relaxed mb-4">
                Untuk organisasi dengan domain sendiri (sekitar 2.000/hari). Integrasi OAuth dijadwalkan tahap lanjutan.
              </p>
            </div>
            <button
              type="button"
              disabled
              className="w-full rounded-xl bg-stone-100 py-2 text-xs font-medium text-stone-500 cursor-not-allowed"
            >
              OAuth Workspace (Tahap Lanjutan)
            </button>
          </div>

          <div className="rounded-xl border-2 border-[#0f766e]/30 bg-[#f7fbfa] p-4 flex flex-col justify-between">
            <div>
              <h3 className="font-semibold text-stone-900 mb-1">SMTP domain sendiri</h3>
              <p className="text-xs text-stone-600 leading-relaxed mb-4">
                Untuk email dari hosting atau server sendiri. Isi data server, lalu atur sendiri batas kirim hariannya.
              </p>
            </div>
            {canManage && (
              <Button
                type="button"
                onClick={openCreateModal}
                className="w-full rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white"
              >
                Isi data SMTP
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-[#eef7f5] px-4 py-3 text-xs text-stone-700">
          <Lock className="h-4 w-4 text-[#0f766e] shrink-0" />
          <span>
            <strong>Kata sandi dan izin akses disimpan terenkripsi</strong> dan tidak pernah ditampilkan lagi setelah disimpan.
          </span>
        </div>
      </div>

      {/* Modal Form SMTP */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl border border-[#e6e4dd]">
            <h2 className="text-lg font-bold text-stone-900 mb-1">
              {editing ? `Atur pengirim ${editing.email}` : 'Tambah pengirim SMTP'}
            </h2>
            <p className="text-xs text-stone-500 mb-4">
              Kata sandi disimpan terenkripsi dan tidak akan ditampilkan kembali.
            </p>

            <form onSubmit={handleSaveSender} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Email pengirim</Label>
                  <Input
                    type="email"
                    required
                    disabled={Boolean(editing)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="info@domainanda.id"
                  />
                </div>
                <div>
                  <Label>Nama tampil</Label>
                  <Input
                    required
                    value={namaTampil}
                    onChange={(e) => setNamaTampil(e.target.value)}
                    placeholder="Panitia Seminar"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <Label>Server SMTP (Host)</Label>
                  <Input
                    required
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="smtp.domainanda.id"
                  />
                </div>
                <div>
                  <Label>Port</Label>
                  <Input
                    type="number"
                    required
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label>Username SMTP</Label>
                  <Input
                    required
                    value={smtpUser}
                    onChange={(e) => setSmtpUser(e.target.value)}
                    placeholder="info@domainanda.id"
                  />
                </div>
                <div>
                  <Label>
                    {editing ? 'Kata sandi baru (kosongkan jika tetap)' : 'Kata sandi SMTP'}
                  </Label>
                  <Input
                    type="password"
                    required={!editing}
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Batas kirim per hari</Label>
                  <Input
                    type="number"
                    min={10}
                    max={50000}
                    value={kuota}
                    onChange={(e) => setKuota(e.target.value)}
                  />
                </div>
                <div>
                  <Label>Jeda antar email (detik)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={60}
                    value={jeda}
                    onChange={(e) => setJeda(e.target.value)}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-stone-700 pt-1">
                <input
                  type="checkbox"
                  checked={smtpSecure}
                  onChange={(e) => setSmtpSecure(e.target.checked)}
                />
                Gunakan koneksi SSL langsung (umumnya port 465)
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" onClick={() => setShowModal(false)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={saving}
                  className="bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  {saving ? 'Menyimpan...' : 'Simpan pengirim'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Kirim Email Uji Verifikasi */}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-[#e6e4dd]">
            <div className="flex items-center gap-2 mb-2">
              <Mail className="h-5 w-5 text-[#0f766e]" />
              <h2 className="text-lg font-bold text-stone-900">Verifikasi {verifyTarget.email}</h2>
            </div>
            <p className="text-xs text-stone-500 mb-4">
              Kami akan mengirim email uji ke alamat berikut untuk memastikan server pengirim berfungsi.
            </p>
            <form onSubmit={handleVerify} className="space-y-4">
              <div>
                <Label>Kirim email uji ke</Label>
                <Input
                  type="email"
                  required
                  value={verifyEmail}
                  onChange={(e) => setVerifyEmail(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={verifying}
                  className="bg-[#0f766e] hover:bg-[#0d5f59] text-white"
                >
                  {verifying ? 'Mengirim...' : 'Kirim email uji'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
