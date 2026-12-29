'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';
import { Button, Input, Label } from '@/components/ui';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload: Record<string, string> = { email, password };
      if (requires2fa && totpCode.trim()) {
        payload.totp_code = totpCode.trim();
      }
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.requires2fa) setRequires2fa(true);
        setError(data.error || 'Gagal masuk');
        return;
      }
      if (data.requires2fa) {
        setRequires2fa(true);
        return;
      }
      if (data.user?.peran === 'admin_pusat') {
        router.push('/dashboard/admin-pusat');
      } else {
        router.push('/dashboard');
      }
      router.refresh();
    } catch {
      setError('Gagal terhubung ke server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#f8f7f3] px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#e6e4dd] bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="h-9 w-9 rounded-lg bg-[#0f766e] flex items-center justify-center text-white">
            <Mail className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold text-stone-900">Gomail</span>
        </div>

        <h1 className="text-2xl font-bold text-stone-900 mb-1">Masuk ke akun Anda</h1>
        <p className="text-sm text-stone-500 mb-6">
          Gunakan email dan kata sandi yang diberikan oleh Admin organisasi.
        </p>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-stone-700">
              Email
            </Label>
            <Input
              id="email"
              type="email"
              required
              disabled={requires2fa}
              placeholder="nama@organisasi.id"
              className="border-[#e6e4dd] bg-white text-stone-900 focus-visible:ring-[#0f766e]"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-stone-700">
              Kata sandi
            </Label>
            <Input
              id="password"
              type="password"
              required
              disabled={requires2fa}
              placeholder="Masukkan kata sandi"
              className="border-[#e6e4dd] bg-white text-stone-900 focus-visible:ring-[#0f766e]"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {requires2fa && (
            <div className="space-y-1.5">
              <Label htmlFor="totp" className="text-stone-700">
                Kode Authenticator (6 digit)
              </Label>
              <Input
                id="totp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                placeholder="123456"
                className="border-[#e6e4dd] bg-white text-stone-900 tracking-widest"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
              />
            </div>
          )}

          <Button
            type="submit"
            className="w-full bg-[#0f766e] hover:bg-[#0d5f59] text-white rounded-xl h-10"
            disabled={loading}
          >
            {loading ? 'Memproses...' : requires2fa ? 'Verifikasi & Masuk' : 'Masuk'}
          </Button>

          {requires2fa && (
            <button
              type="button"
              onClick={() => {
                setRequires2fa(false);
                setTotpCode('');
                setError('');
              }}
              className="w-full text-xs text-stone-500 hover:text-stone-800"
            >
              Ganti akun
            </button>
          )}
        </form>
      </div>
    </main>
  );
}
