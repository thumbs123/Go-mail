'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Plus, ShieldAlert, Lock } from 'lucide-react';
import { DashboardShell, useDashboard } from '@/components/DashboardShell';
import { labelPeran } from '@/lib/rbac';

interface OrganisasiItem {
  organisasi_id: string;
  nama: string;
  slug: string;
  domain_utama: string | null;
  status: 'aktif' | 'nonaktif';
  paket_id: string | null;
  paket_nama: string | null;
  kuota_harian_override: number | null;
  kuota_bulanan_efektif: number;
  jumlah_anggota: number;
  pemakaian_bulan_ini: number;
  dokumen_bulan_ini: number;
  mendekati_batas: boolean;
  created_at: string;
}

interface PaketItem {
  paket_id: string;
  kode: string;
  nama: string;
  kuota_email_harian: number;
  kuota_email_bulanan: number;
  maks_pengirim: number;
  maks_anggota: number;
}

interface PenggunaItem {
  pengguna_id: string;
  email: string;
  nama: string;
  is_admin_pusat: boolean;
  is_2fa_enabled: boolean;
  last_login_at: string | null;
  keanggotaan: Array<{ organisasi_nama: string; peran: string; status: string }>;
}

interface AuditItem {
  audit_id: string;
  aksi: string;
  entitas: string;
  ringkasan: string;
  aktor_peran: string;
  organisasi_nama: string | null;
  created_at: string;
}

interface AdminPusatData {
  ringkasan: {
    organisasi_aktif: number;
    organisasi_nonaktif: number;
    email_bulan_ini: number;
    dokumen_bulan_ini: number;
    mendekati_batas: number;
  };
  organisasi: OrganisasiItem[];
  paket: PaketItem[];
  pengguna: PenggunaItem[];
  audit_log: AuditItem[];
}

function formatTanggal(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatWaktu(iso: string): string {
  return new Date(iso).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function AdminPusatContent() {
  const { user } = useDashboard();
  const searchParams = useSearchParams();
  const tab = searchParams.get('tab') || 'organisasi';

  const [data, setData] = useState<AdminPusatData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Modal tambah organisasi
  const [showAdd, setShowAdd] = useState(false);
  const [newNama, setNewNama] = useState('');
  const [newDomain, setNewDomain] = useState('');
  const [newPaketId, setNewPaketId] = useState('');
  const [newAdminNama, setNewAdminNama] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Modal kelola organisasi
  const [kelolaOrg, setKelolaOrg] = useState<OrganisasiItem | null>(null);
  const [editStatus, setEditStatus] = useState<'aktif' | 'nonaktif'>('aktif');
  const [editPaketId, setEditPaketId] = useState('');
  const [editOverride, setEditOverride] = useState('');
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin-pusat');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Gagal memuat data Admin Pusat');
      } else {
        setData(json);
        if (!newPaketId && json.paket?.length > 0) {
          setNewPaketId(json.paket[0].paket_id);
        }
      }
    } catch {
      setError('Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateOrg(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError('');
    setInfo('');
    try {
      const res = await fetch('/api/admin-pusat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama: newNama,
          domain_utama: newDomain || undefined,
          paket_id: newPaketId || undefined,
          admin_nama: newAdminNama,
          admin_email: newAdminEmail,
          admin_password: newAdminPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Gagal menambah organisasi');
      } else {
        setShowAdd(false);
        setNewNama('');
        setNewDomain('');
        setNewAdminNama('');
        setNewAdminEmail('');
        setNewAdminPassword('');
        setInfo(`Organisasi "${json.organisasi.nama}" berhasil dibuat.`);
        await loadData();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickActivate(org: OrganisasiItem) {
    setError('');
    setInfo('');
    const res = await fetch('/api/admin-pusat', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ organisasi_id: org.organisasi_id, status: 'aktif' }),
    });
    if (res.ok) {
      setInfo(`${org.nama} diaktifkan kembali.`);
      await loadData();
    }
  }

  async function handleSaveKelola() {
    if (!kelolaOrg) return;
    setSaving(true);
    setError('');
    setInfo('');
    try {
      const overrideNum = editOverride.trim() === '' ? null : Number(editOverride);
      const res = await fetch('/api/admin-pusat', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organisasi_id: kelolaOrg.organisasi_id,
          status: editStatus,
          paket_id: editPaketId || undefined,
          kuota_harian_override: overrideNum,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Gagal menyimpan perubahan');
      } else {
        setKelolaOrg(null);
        setInfo(`Pengaturan ${kelolaOrg.nama} diperbarui.`);
        await loadData();
      }
    } finally {
      setSaving(false);
    }
  }

  if (!user.is_admin_pusat) {
    return (
      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-8 text-center">
        <ShieldAlert className="h-8 w-8 text-amber-600 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-stone-900">Akses Khusus Admin Pusat</h1>
        <p className="text-sm text-stone-600 mt-1">
          Halaman ini hanya dapat dibuka oleh pengelola platform.
        </p>
      </div>
    );
  }

  const judulHalaman: Record<string, { title: string; sub: string }> = {
    ringkasan: {
      title: 'Ringkasan platform',
      sub: 'Pantau kesehatan operasional lintas organisasi tanpa mengakses isi pesan.',
    },
    organisasi: {
      title: 'Organisasi',
      sub: 'Kelola seluruh organisasi yang memakai platform ini.',
    },
    pengguna: {
      title: 'Pengguna platform',
      sub: 'Daftar akun terdaftar dan keanggotaan organisasi.',
    },
    paket: {
      title: 'Kuota dan paket',
      sub: 'Batas pengiriman harian, bulanan, dan kapasitas anggota tiap paket.',
    },
    audit: {
      title: 'Log audit',
      sub: 'Rekaman aktivitas administratif untuk kepatuhan dan keamanan.',
    },
  };

  const head = judulHalaman[tab] || judulHalaman.organisasi;
  const r = data?.ringkasan;

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">{head.title}</h1>
          <p className="text-sm text-stone-600 mt-1">{head.sub}</p>
        </div>

        {(tab === 'organisasi' || tab === 'ringkasan') && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0d625c]"
          >
            <Plus className="h-4 w-4" />
            Tambah organisasi
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-xl border border-[#b7dfd6] bg-[#e6f4f1] px-4 py-3 text-sm text-[#0f5a53]">
          {info}
        </div>
      )}

      {/* 4 Kartu KPI */}
      {(tab === 'organisasi' || tab === 'ringkasan') && r && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
            <div className="text-xs font-medium text-stone-500">Organisasi aktif</div>
            <div className="mt-2 text-2xl font-bold text-stone-900">{r.organisasi_aktif}</div>
            <div className="mt-1 text-xs text-stone-500">
              ditambah {r.organisasi_nonaktif} dinonaktifkan
            </div>
          </div>

          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
            <div className="text-xs font-medium text-stone-500">Email terkirim bulan ini</div>
            <div className="mt-2 text-2xl font-bold text-stone-900">
              {r.email_bulan_ini.toLocaleString('id-ID')}
            </div>
            <div className="mt-1 text-xs text-stone-500">Gabungan semua organisasi</div>
          </div>

          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
            <div className="text-xs font-medium text-stone-500">Dokumen dibuat bulan ini</div>
            <div className="mt-2 text-2xl font-bold text-stone-900">
              {r.dokumen_bulan_ini.toLocaleString('id-ID')}
            </div>
            <div className="mt-1 text-xs text-stone-500">Sertifikat &amp; surat terbit</div>
          </div>

          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
            <div className="text-xs font-medium text-stone-500">Mendekati batas kuota</div>
            <div className="mt-2 text-2xl font-bold text-amber-600">{r.mendekati_batas}</div>
            <div className="mt-1 text-xs text-stone-500">
              {r.mendekati_batas > 0 ? 'Perlu ditinjau' : 'Semua kuota aman'}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-[#e6e4dd] bg-white p-8 text-center text-sm text-stone-500">
          Memuat data platform...
        </div>
      ) : !data ? null : (
        <>
          {(tab === 'organisasi' || tab === 'ringkasan') && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Daftar Organisasi */}
              <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
                <div className="px-5 py-4 border-b border-[#e6e4dd]">
                  <h2 className="text-sm font-semibold text-stone-900">Daftar organisasi</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#e6e4dd] text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        <th className="py-3 px-5">Organisasi</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Anggota</th>
                        <th className="py-3 px-3">Pemakaian bulan ini</th>
                        <th className="py-3 px-5 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 text-sm">
                      {data.organisasi.map((org) => {
                        const pct = Math.min(
                          100,
                          org.kuota_bulanan_efektif > 0
                            ? Math.round((org.pemakaian_bulan_ini / org.kuota_bulanan_efektif) * 100)
                            : 0
                        );
                        return (
                          <tr key={org.organisasi_id} className="hover:bg-stone-50/70">
                            <td className="py-3.5 px-5">
                              <div className="font-semibold text-stone-900">{org.nama}</div>
                              <div className="text-xs text-stone-500">
                                Dibuat {formatTanggal(org.created_at)}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 whitespace-nowrap">
                              {org.status === 'aktif' ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                                  Aktif
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500">
                                  <span className="h-1.5 w-1.5 rounded-full bg-stone-400" />
                                  Dinonaktifkan
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-3 text-xs text-stone-700 whitespace-nowrap">
                              {org.jumlah_anggota} orang
                            </td>
                            <td className="py-3.5 px-3 min-w-[170px]">
                              <div className="text-xs text-stone-700">
                                {org.pemakaian_bulan_ini.toLocaleString('id-ID')} dari{' '}
                                {org.kuota_bulanan_efektif.toLocaleString('id-ID')} email
                              </div>
                              <div className="mt-1.5 h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    org.mendekati_batas ? 'bg-amber-500' : 'bg-[#0f766e]'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              {org.status === 'aktif' ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setKelolaOrg(org);
                                    setEditStatus(org.status);
                                    setEditPaketId(org.paket_id || '');
                                    setEditOverride(
                                      org.kuota_harian_override ? String(org.kuota_harian_override) : ''
                                    );
                                  }}
                                  className="rounded-lg border border-stone-200 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                                >
                                  Kelola
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleQuickActivate(org)}
                                  className="rounded-lg border border-stone-200 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                                >
                                  Aktifkan
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Kolom Kanan: Log audit terbaru + Batas akses */}
              <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-stone-900">Log audit terbaru</h2>
                  <Link
                    href="/dashboard/admin-pusat?tab=audit"
                    className="text-xs font-medium text-[#0f766e] hover:underline"
                  >
                    Lihat semua
                  </Link>
                </div>

                <div className="divide-y divide-stone-100">
                  {data.audit_log.slice(0, 5).map((log) => (
                    <div key={log.audit_id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="text-xs font-medium text-stone-800">{log.ringkasan}</div>
                      <div className="mt-0.5 text-[11px] text-stone-500">
                        {formatWaktu(log.created_at)}
                        {log.organisasi_nama ? ` · ${log.organisasi_nama}` : ''}
                      </div>
                    </div>
                  ))}
                  {data.audit_log.length === 0 && (
                    <p className="text-xs text-stone-500 py-2">Belum ada aktivitas tercatat.</p>
                  )}
                </div>

                <div className="rounded-xl bg-[#e6f4f1] border border-[#b7dfd6] p-3.5 text-xs text-[#0f5a53] leading-relaxed flex gap-2.5">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <strong>Batas akses:</strong> admin pusat tidak dapat membaca isi email atau
                    daftar penerima milik organisasi. Setiap tindakan admin pusat tercatat di log ini.
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'pengguna' && (
            <div className="rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-[#e6e4dd]">
                <h2 className="text-sm font-semibold text-stone-900">
                  {data.pengguna.length} akun terdaftar di platform
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e6e4dd] text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      <th className="py-3 px-5">Pengguna</th>
                      <th className="py-3 px-3">Organisasi &amp; Peran</th>
                      <th className="py-3 px-3">Keamanan 2FA</th>
                      <th className="py-3 px-5">Login terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 text-sm">
                    {data.pengguna.map((u) => (
                      <tr key={u.pengguna_id}>
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-stone-900">{u.nama}</div>
                          <div className="text-xs text-stone-500">{u.email}</div>
                        </td>
                        <td className="py-3.5 px-3 text-xs">
                          {u.is_admin_pusat ? (
                            <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 font-medium">
                              Admin pusat
                            </span>
                          ) : u.keanggotaan.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {u.keanggotaan.map((k, idx) => (
                                <span
                                  key={idx}
                                  className="inline-block rounded-full bg-stone-100 text-stone-700 px-2.5 py-0.5"
                                >
                                  {k.organisasi_nama} · {labelPeran(k.peran)}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-stone-400">Belum tergabung</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-xs">
                          {u.is_2fa_enabled ? (
                            <span className="text-emerald-700 font-medium">Aktif</span>
                          ) : (
                            <span className="text-stone-400">Nonaktif</span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-xs text-stone-600">
                          {u.last_login_at ? formatWaktu(u.last_login_at) : 'Belum pernah'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'paket' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {data.paket.map((p) => (
                <div key={p.paket_id} className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-stone-900">{p.nama}</h3>
                    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-mono text-stone-600">
                      {p.kode}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs text-stone-600 pt-2 border-t border-stone-100">
                    <div className="flex justify-between">
                      <span>Kuota email harian</span>
                      <strong className="text-stone-900">{p.kuota_email_harian.toLocaleString('id-ID')}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Kuota email bulanan</span>
                      <strong className="text-stone-900">{p.kuota_email_bulanan.toLocaleString('id-ID')}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Maksimal pengirim</span>
                      <strong className="text-stone-900">{p.maks_pengirim} akun</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Maksimal anggota</span>
                      <strong className="text-stone-900">{p.maks_anggota} orang</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'audit' && (
            <div className="rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-[#e6e4dd] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-stone-900">50 aktivitas audit terakhir</h2>
              </div>
              <div className="divide-y divide-stone-100">
                {data.audit_log.map((log) => (
                  <div key={log.audit_id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium text-stone-900">{log.ringkasan}</div>
                      <div className="text-xs text-stone-500 mt-0.5">
                        Aksi: <span className="font-mono">{log.aksi}</span> · Peran:{' '}
                        {labelPeran(log.aktor_peran)}
                        {log.organisasi_nama ? ` · ${log.organisasi_nama}` : ''}
                      </div>
                    </div>
                    <div className="text-xs text-stone-500 whitespace-nowrap">
                      {formatWaktu(log.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Tambah Organisasi */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleCreateOrg}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-stone-900">Tambah organisasi baru</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Organisasi baru dibuat sekaligus dengan satu akun Admin organisasi awal.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-stone-700 mb-1">Nama organisasi</label>
                <input
                  type="text"
                  required
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  placeholder="Contoh: Himpunan Mahasiswa Sipil"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Domain (opsional)</label>
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="hms-kampus.id"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Paket</label>
                <select
                  value={newPaketId}
                  onChange={(e) => setNewPaketId(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                >
                  {data?.paket.map((pk) => (
                    <option key={pk.paket_id} value={pk.paket_id}>
                      {pk.nama} ({pk.kuota_email_bulanan.toLocaleString('id-ID')}/bln)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Nama admin awal</label>
                <input
                  type="text"
                  required
                  value={newAdminNama}
                  onChange={(e) => setNewAdminNama(e.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Email admin awal</label>
                <input
                  type="email"
                  required
                  value={newAdminEmail}
                  onChange={(e) => setNewAdminEmail(e.target.value)}
                  placeholder="admin@organisasi.id"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Kata sandi awal (minimal 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newAdminPassword}
                  onChange={(e) => setNewAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-[#0f766e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0d625c] disabled:opacity-60"
              >
                {creating ? 'Menyimpan...' : 'Buat organisasi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Kelola Organisasi */}
      {kelolaOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-stone-900">Kelola {kelolaOrg.nama}</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Atur status aktif serta batas kuota pengiriman organisasi.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Status organisasi</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as 'aktif' | 'nonaktif')}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Dinonaktifkan</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Paket kuota</label>
              <select
                value={editPaketId}
                onChange={(e) => setEditPaketId(e.target.value)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
              >
                {data?.paket.map((pk) => (
                  <option key={pk.paket_id} value={pk.paket_id}>
                    {pk.nama} ({pk.kuota_email_bulanan.toLocaleString('id-ID')}/bln)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Override kuota harian (opsional, kosongkan untuk ikut paket)
              </label>
              <input
                type="number"
                min={50}
                max={500000}
                value={editOverride}
                onChange={(e) => setEditOverride(e.target.value)}
                placeholder="Contoh: 5000"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setKelolaOrg(null)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveKelola}
                className="rounded-xl bg-[#0f766e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0d625c] disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPusatPage() {
  return (
    <DashboardShell>
      <Suspense fallback={<div className="text-sm text-stone-500">Memuat...</div>}>
        <AdminPusatContent />
      </Suspense>
    </DashboardShell>
  );
}
