'use client';

import { useEffect, useState, FormEvent } from 'react';
import { ShieldCheck, Lock } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';
import { useDashboard } from '@/components/DashboardShell';

export default function KeamananPage() {
  const { user, refreshUser } = useDashboard();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const [secret, setSecret] = useState('');
  const [otpUri, setOtpUri] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [tfaMsg, setTfaMsg] = useState('');
  const [tfaErr, setTfaErr] = useState('');

  useEffect(() => {
    if (!user.is_2fa_enabled) {
      fetch('/api/auth/2fa')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) {
            setSecret(d.secret || '');
            setOtpUri(d.otpauth_uri || '');
          }
        });
    }
  }, [user.is_2fa_enabled]);

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    const res = await fetch('/api/keamanan', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    const d = await res.json();
    if (!res.ok) {
      setPwErr(d.error || 'Gagal memperbarui kata sandi');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPwMsg('Kata sandi berhasil diperbarui.');
  }

  async function handleToggle2fa(e: FormEvent) {
    e.preventDefault();
    setTfaMsg('');
    setTfaErr('');
    const action = user.is_2fa_enabled ? 'disable' : 'enable';
    const res = await fetch('/api/auth/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        secret: action === 'enable' ? secret : undefined,
        code: totpCode,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setTfaErr(d.error || 'Kode Authenticator tidak cocok');
      return;
    }
    setTotpCode('');
    setTfaMsg(
      action === 'enable' ? 'Verifikasi 2 langkah berhasil diaktifkan.' : 'Verifikasi 2 langkah dinonaktifkan.'
    );
    await refreshUser();
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900">Keamanan akun</h1>
        <p className="text-sm text-stone-500">
          Kelola kata sandi dan verifikasi 2 langkah untuk akun {user.email}.
        </p>
      </div>

      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#0f766e]" />
          <h2 className="text-base font-semibold text-stone-900">Ganti kata sandi</h2>
        </div>
        {pwMsg && <p className="text-xs text-emerald-700">{pwMsg}</p>}
        {pwErr && <p className="text-xs text-red-600">{pwErr}</p>}
        <form onSubmit={handlePasswordChange} className="space-y-3 max-w-md">
          <div>
            <Label className="text-xs">Kata sandi saat ini</Label>
            <Input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Kata sandi baru (min. 8 karakter)</Label>
            <Input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white">
            Simpan kata sandi
          </Button>
        </form>
      </div>

      <div className="rounded-2xl border border-[#e6e4dd] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#0f766e]" />
            <h2 className="text-base font-semibold text-stone-900">Verifikasi 2 langkah (TOTP)</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              user.is_2fa_enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'
            }`}
          >
            {user.is_2fa_enabled ? 'Aktif' : 'Belum aktif'}
          </span>
        </div>

        {tfaMsg && <p className="text-xs text-emerald-700">{tfaMsg}</p>}
        {tfaErr && <p className="text-xs text-red-600">{tfaErr}</p>}

        {!user.is_2fa_enabled && secret && (
          <div className="rounded-xl bg-[#faf9f6] border border-[#eceae4] p-4 space-y-2 text-xs text-stone-700">
            <div>Masukkan kunci ini ke Google Authenticator / Authy Anda:</div>
            <div className="font-mono font-bold text-sm text-stone-900 select-all">{secret}</div>
            <div className="text-[11px] text-stone-500 break-all">{otpUri}</div>
          </div>
        )}

        <form onSubmit={handleToggle2fa} className="space-y-3 max-w-md">
          <div>
            <Label className="text-xs">Kode 6 digit dari aplikasi Authenticator</Label>
            <Input
              required
              maxLength={6}
              inputMode="numeric"
              placeholder="123456"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant={user.is_2fa_enabled ? 'outline' : 'default'}
            className={
              user.is_2fa_enabled
                ? 'rounded-xl border-red-200 text-red-700'
                : 'rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white'
            }
          >
            {user.is_2fa_enabled ? 'Nonaktifkan 2FA' : 'Aktifkan 2FA'}
          </Button>
        </form>
      </div>
    </div>
  );
}
