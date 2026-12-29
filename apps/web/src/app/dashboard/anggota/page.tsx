'use client';

import { useEffect, useState } from 'react';
import { Copy, Check, MailPlus, ShieldAlert, Trash2, UserCheck, UserX } from 'lucide-react';
import { DashboardShell, useDashboard } from '@/components/DashboardShell';
import { labelPeran, PeranOrganisasi } from '@/lib/rbac';

interface AnggotaItem {
  keanggotaan_id: string;
  pengguna_id: string;
  peran: PeranOrganisasi;
  status: 'aktif' | 'nonaktif';
  created_at: string;
  email: string;
  nama: string;
  last_login_at: string | null;
}

interface UndanganItem {
  undangan_id: string;
  email: string;
  peran: PeranOrganisasi;
  kedaluwarsa_pada: string;
  created_at: string;
}

const BADGE_PERAN: Record<PeranOrganisasi, string> = {
  admin_organisasi: 'bg-[#e6f4f1] text-[#0f5a53]',
  desainer: 'bg-sky-50 text-sky-700',
  pengirim: 'bg-amber-50 text-amber-800',
  pelihat: 'bg-stone-100 text-stone-700',
};

function formatTerakhirAktif(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  const d = new Date(iso);
  const now = new Date();
  const sameDay =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  const jam = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Hari ini, ${jam}`;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatTanggalPendek(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function inisial(nama: string): string {
  const parts = nama.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return nama.slice(0, 2).toUpperCase();
}

function AnggotaContent() {
  const { user } = useDashboard();
  const [anggota, setAnggota] = useState<AnggotaItem[]>([]);
  const [undangan, setUndangan] = useState<UndanganItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Form undangan kanan
  const [emailUndang, setEmailUndang] = useState('');
  const [peranUndang, setPeranUndang] = useState<PeranOrganisasi>('pengirim');
  const [submitting, setSubmitting] = useState(false);
  const [lastInviteUrl, setLastInviteUrl] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Modal/drawer atur anggota
  const [editing, setEditing] = useState<AnggotaItem | null>(null);
  const [editPeran, setEditPeran] = useState<PeranOrganisasi>('pengirim');
  const [savingEdit, setSavingEdit] = useState(false);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/anggota');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal memuat daftar anggota');
      } else {
        setAnggota(data.anggota || []);
        setUndangan(data.undangan || []);
      }
    } catch {
      setError('Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleUndang(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    setLastInviteUrl('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/anggota', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailUndang, peran: peranUndang }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim undangan');
      } else {
        setEmailUndang('');
        setLastInviteUrl(data.tautan_undangan || '');
        setInfo(`Undangan dibuat untuk ${data.undangan.email}.`);
        await loadData();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend(undanganId: string) {
    setError('');
    setInfo('');
    const res = await fetch('/api/anggota', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aksi: 'kirim_ulang_undangan', undangan_id: undanganId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Gagal membuat ulang tautan undangan');
    } else {
      setLastInviteUrl(data.tautan_undangan || '');
      setInfo(`Tautan undangan diperbarui untuk ${data.email}.`);
      await loadData();
    }
  }

  async function handleCancelInvite(undanganId: string) {
    setError('');
    const res = await fetch('/api/anggota', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ aksi: 'batalkan_undangan', undangan_id: undanganId }),
    });
    if (res.ok) {
      await loadData();
    }
  }

  async function handleSavePeran() {
    if (!editing) return;
    setSavingEdit(true);
    setError('');
    try {
      const res = await fetch('/api/anggota', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aksi: 'ubah_peran',
          keanggotaan_id: editing.keanggotaan_id,
          peran: editPeran,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal memperbarui peran');
      } else {
        setEditing(null);
        setInfo('Peran anggota diperbarui.');
        await loadData();
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleStatus(item: AnggotaItem) {
    setError('');
    const nextStatus = item.status === 'aktif' ? 'nonaktif' : 'aktif';
    const res = await fetch('/api/anggota', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aksi: 'ubah_status',
        keanggotaan_id: item.keanggotaan_id,
        status: nextStatus,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Gagal mengubah status');
    } else {
      setEditing(null);
      await loadData();
    }
  }

  async function handleRemove(item: AnggotaItem) {
    setError('');
    const res = await fetch('/api/anggota', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        aksi: 'hapus_anggota',
        keanggotaan_id: item.keanggotaan_id,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Gagal menghapus anggota');
    } else {
      setEditing(null);
      setInfo(`${item.nama} dihapus dari organisasi.`);
      await loadData();
    }
  }

  async function copyInviteUrl() {
    if (!lastInviteUrl) return;
    await navigator.clipboard.writeText(lastInviteUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  }

  if (user.peran !== 'admin_organisasi') {
    return (
      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-8 text-center">
        <ShieldAlert className="h-8 w-8 text-amber-600 mx-auto mb-3" />
        <h1 className="text-lg font-bold text-stone-900">Akses Terbatas</h1>
        <p className="text-sm text-stone-600 mt-1">
          Hanya Admin organisasi yang dapat melihat dan mengatur daftar anggota.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">Anggota</h1>
        <p className="text-sm text-stone-600 mt-1">
          Atur siapa saja yang bisa memakai aplikasi untuk organisasi Anda, dan apa yang boleh mereka lakukan.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-xl border border-[#b7dfd6] bg-[#e6f4f1] px-4 py-3 text-sm text-[#0f5a53] space-y-2">
          <div>{info}</div>
          {lastInviteUrl && (
            <div className="flex items-center gap-2 rounded-lg bg-white/80 border border-[#b7dfd6] px-3 py-2">
              <input
                type="text"
                readOnly
                value={lastInviteUrl}
                className="flex-1 bg-transparent text-xs font-mono text-stone-800 outline-none"
              />
              <button
                type="button"
                onClick={copyInviteUrl}
                className="inline-flex items-center gap-1 rounded-md bg-[#0f766e] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0d625c]"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedUrl ? 'Tersalin' : 'Salin tautan'}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Tabel Anggota & Undangan */}
        <div className="lg:col-span-2 rounded-2xl border border-[#e6e4dd] bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e6e4dd] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-stone-900">
              {anggota.length} anggota
              {undangan.length > 0 && (
                <span className="font-normal text-stone-500"> · {undangan.length} undangan menunggu</span>
              )}
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-stone-500">Memuat daftar anggota...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#e6e4dd] text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    <th className="py-3 px-5">Nama</th>
                    <th className="py-3 px-3">Peran</th>
                    <th className="py-3 px-3">Terakhir aktif</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {anggota.map((item) => (
                    <tr key={item.keanggotaan_id} className="hover:bg-stone-50/70">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 rounded-full bg-[#e6f4f1] text-[#0f5a53] flex items-center justify-center text-xs font-bold">
                            {inisial(item.nama)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-stone-900 truncate">
                              {item.nama}
                              {item.pengguna_id === user.pengguna_id && (
                                <span className="ml-1.5 text-[11px] text-stone-400 font-normal">(Anda)</span>
                              )}
                            </div>
                            <div className="text-xs text-stone-500 truncate">{item.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            BADGE_PERAN[item.peran]
                          }`}
                        >
                          {labelPeran(item.peran)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-stone-600 whitespace-nowrap">
                        {formatTerakhirAktif(item.last_login_at)}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {item.status === 'aktif' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500">
                            <span className="h-1.5 w-1.5 rounded-full bg-stone-400" />
                            Nonaktif
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(item);
                            setEditPeran(item.peran);
                          }}
                          className="rounded-lg border border-stone-200 px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                        >
                          Atur
                        </button>
                      </td>
                    </tr>
                  ))}

                  {undangan.map((inv) => (
                    <tr key={inv.undangan_id} className="bg-stone-50/40">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center text-xs font-bold">
                            ?
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-stone-800 truncate">{inv.email}</div>
                            <div className="text-xs text-stone-500">
                              Diundang {formatTanggalPendek(inv.created_at)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            BADGE_PERAN[inv.peran]
                          }`}
                        >
                          {labelPeran(inv.peran)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-stone-400">—</td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          Menunggu
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleResend(inv.undangan_id)}
                          className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                        >
                          Kirim ulang
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelInvite(inv.undangan_id)}
                          title="Batalkan undangan"
                          className="rounded-lg border border-stone-200 p-1 text-stone-500 hover:text-rose-700 hover:bg-rose-50 align-middle"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Kolom Kanan */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5">
            <h2 className="text-sm font-semibold text-stone-900">Undang anggota baru</h2>
            <form onSubmit={handleUndang} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Alamat email</label>
                <input
                  type="email"
                  required
                  value={emailUndang}
                  onChange={(e) => setEmailUndang(e.target.value)}
                  placeholder="nama@domain.id"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 focus:border-[#0f766e] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Peran</label>
                <select
                  value={peranUndang}
                  onChange={(e) => setPeranUndang(e.target.value as PeranOrganisasi)}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#0f766e] focus:outline-none"
                >
                  <option value="pengirim">Pengirim — bisa kirim email</option>
                  <option value="desainer">Desainer — bisa buat template &amp; dokumen</option>
                  <option value="pelihat">Pelihat — hanya melihat riwayat</option>
                  <option value="admin_organisasi">Admin organisasi — akses penuh</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0d625c] disabled:opacity-60"
              >
                <MailPlus className="h-4 w-4" />
                {submitting ? 'Memproses...' : 'Kirim undangan'}
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-[#e6e4dd] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-stone-900">Apa yang bisa dilakukan tiap peran</h2>
            <div className="space-y-3 text-xs leading-relaxed">
              <div>
                <div className="font-semibold text-stone-800">Admin organisasi</div>
                <p className="text-stone-600">Semua fitur, termasuk pengirim email dan kelola anggota.</p>
              </div>
              <div>
                <div className="font-semibold text-stone-800">Desainer</div>
                <p className="text-stone-600">Buat dan ubah template email serta dokumen. Tidak bisa mengirim.</p>
              </div>
              <div>
                <div className="font-semibold text-stone-800">Pengirim</div>
                <p className="text-stone-600">Kirim email memakai template yang ada, lihat riwayat, kelola absensi.</p>
              </div>
              <div>
                <div className="font-semibold text-stone-800">Pelihat</div>
                <p className="text-stone-600">Hanya melihat riwayat pengiriman dan laporan kehadiran.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Atur Anggota */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-stone-900">Atur Anggota</h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {editing.nama} · {editing.email}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">Peran di organisasi</label>
              <select
                value={editPeran}
                onChange={(e) => setEditPeran(e.target.value as PeranOrganisasi)}
                className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#0f766e] focus:outline-none"
              >
                <option value="admin_organisasi">Admin organisasi</option>
                <option value="desainer">Desainer</option>
                <option value="pengirim">Pengirim</option>
                <option value="pelihat">Pelihat</option>
              </select>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-stone-100">
              <div className="flex items-center gap-2">
                {editing.pengguna_id !== user.pengguna_id && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(editing)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                    >
                      {editing.status === 'aktif' ? (
                        <>
                          <UserX className="h-3.5 w-3.5" /> Nonaktifkan
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" /> Aktifkan
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(editing)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={handleSavePeran}
                  className="rounded-lg bg-[#0f766e] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0d625c] disabled:opacity-60"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AnggotaPage() {
  return (
    <DashboardShell>
      <AnggotaContent />
    </DashboardShell>
  );
}
