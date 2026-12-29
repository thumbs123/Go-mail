'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import { labelPeran } from '@/lib/rbac';

interface UndanganInfo {
  email: string;
  peran: string;
  organisasi_nama: string;
  sudah_punya_akun: boolean;
}

export default function TerimaUndanganPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [info, setInfo] = useState<UndanganInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [nama, setNama] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/undangan/${params.token}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Undangan tidak valid');
        } else {
          setInfo(data.undangan);
        }
      } catch {
        setError('Gagal memuat undangan');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = info?.sudah_punya_akun ? {} : { nama, password };
      const res = await fetch(`/api/undangan/${params.token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal menerima undangan');
      } else {
        router.push('/dashboard');
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8f7f3] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#e6e4dd] bg-white p-7 space-y-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-[#0f766e] flex items-center justify-center text-white">
            <Mail className="h-4 w-4" />
          </div>
          <div className="text-lg font-bold tracking-tight text-stone-900">Gomail</div>
        </div>

        {loading ? (
          <p className="text-sm text-stone-600">Memeriksa tautan undangan...</p>
        ) : error && !info ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <Link
              href="/login"
              className="block text-center rounded-xl border border-stone-200 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
            >
              Ke halaman masuk
            </Link>
          </div>
        ) : info ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-xl bg-[#e6f4f1] border border-[#b7dfd6] p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0f5a53]">
                <CheckCircle2 className="h-4 w-4" />
                Undangan Organisasi
              </div>
              <p className="text-sm text-stone-800">
                Anda diundang bergabung ke <strong>{info.organisasi_nama}</strong> sebagai{' '}
                <strong>{labelPeran(info.peran)}</strong>.
              </p>
              <p className="text-xs text-stone-600">Email: {info.email}</p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                {error}
              </div>
            )}

            {!info.sudah_punya_akun && (
              <>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Nama lengkap</label>
                  <input
                    type="text"
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Nama Anda"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Buat kata sandi (minimal 8 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#0f766e] py-2.5 text-sm font-semibold text-white hover:bg-[#0d625c] disabled:opacity-60"
            >
              {submitting ? 'Memproses...' : 'Terima Undangan & Masuk'}
            </button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
