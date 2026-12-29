'use client';

import { createContext, Suspense, useContext, useEffect, useState, ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Home,
  Send,
  Mail,
  FileText,
  Clock,
  AtSign,
  ScanLine,
  Users,
  ShieldCheck,
  Building2,
  Gauge,
  LayoutDashboard,
  ScrollText,
  LogOut,
  Lock,
} from 'lucide-react';
import { cekIzin, FiturMenu, labelPeran, PeranPengguna } from '@/lib/rbac';

export interface DashboardUser {
  pengguna_id: string;
  organisasi_id: string | null;
  organisasi_nama: string | null;
  domain_utama: string | null;
  email: string;
  nama: string;
  peran: PeranPengguna;
  is_admin_pusat: boolean;
  is_2fa_enabled: boolean;
}

interface DashboardContextValue {
  user: DashboardUser;
  refreshUser: () => Promise<void>;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard() {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error('useDashboard must be used inside DashboardShell');
  return ctx;
}

interface NavItem {
  fitur: FiturMenu;
  label: string;
  href: string;
  icon: typeof Home;
}

const MENU_UTAMA: NavItem[] = [{ fitur: 'beranda', label: 'Beranda', href: '/dashboard', icon: Home }];

const MENU_KIRIM: NavItem[] = [
  { fitur: 'kirim', label: 'Kirim Email', href: '/dashboard/kirim', icon: Send },
  { fitur: 'template', label: 'Template Email', href: '/dashboard/template', icon: Mail },
  { fitur: 'dokumen', label: 'Dokumen', href: '/dashboard/dokumen', icon: FileText },
  { fitur: 'riwayat', label: 'Riwayat', href: '/dashboard/riwayat', icon: Clock },
];

const MENU_PENGATURAN: NavItem[] = [
  { fitur: 'pengirim', label: 'Pengirim', href: '/dashboard/pengirim', icon: AtSign },
  { fitur: 'absensi', label: 'Absensi', href: '/dashboard/absensi', icon: ScanLine },
  { fitur: 'anggota', label: 'Anggota', href: '/dashboard/anggota', icon: Users },
];

const MENU_ADMIN_PUSAT = [
  { key: 'ringkasan', label: 'Ringkasan platform', href: '/dashboard/admin-pusat?tab=ringkasan', icon: LayoutDashboard },
  { key: 'organisasi', label: 'Organisasi', href: '/dashboard/admin-pusat', icon: Building2 },
  { key: 'pengguna', label: 'Pengguna platform', href: '/dashboard/admin-pusat?tab=pengguna', icon: Users },
  { key: 'paket', label: 'Kuota dan paket', href: '/dashboard/admin-pusat?tab=paket', icon: Gauge },
  { key: 'audit', label: 'Log audit', href: '/dashboard/admin-pusat?tab=audit', icon: ScrollText },
];

function AdminPusatNav({ pathname }: { pathname: string }) {
  const searchParams = useSearchParams();
  const activeAdminTab = searchParams.get('tab') || 'organisasi';

  return (
    <div className="space-y-1">
      {MENU_ADMIN_PUSAT.map((item) => {
        const Icon = item.icon;
        const active = pathname.startsWith('/dashboard/admin-pusat') && activeAdminTab === item.key;
        return (
          <Link
            key={item.key}
            href={item.href}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
              active
                ? 'bg-white/10 text-white'
                : 'text-stone-400 hover:bg-white/5 hover:text-stone-200'
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#2dd4bf]' : 'text-stone-500'}`} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<DashboardUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadSession() {
    try {
      const res = await fetch('/api/auth');
      if (!res.ok) {
        router.replace('/login');
        return;
      }
      const data = await res.json();
      setUser(data.user);
    } catch {
      router.replace('/login');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleLogout() {
    await fetch('/api/auth', { method: 'DELETE' });
    router.push('/login');
    router.refresh();
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-[#f8f7f3] text-stone-600 text-sm">
        Memuat ruang kerja...
      </main>
    );
  }

  if (!user) return null;

  const renderLink = (item: NavItem) => {
    if (!cekIzin(user.peran, item.fitur, 'lihat')) return null;
    const active =
      item.href === '/dashboard'
        ? pathname === '/dashboard'
        : pathname === item.href || pathname.startsWith(item.href + '/');
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
          active
            ? 'bg-[#e6f4f1] text-[#0f5a53]'
            : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
        }`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#0f766e]' : 'text-stone-500'}`} />
        <span>{item.label}</span>
      </Link>
    );
  };

  const kirimItems = MENU_KIRIM.filter((m) => cekIzin(user.peran, m.fitur, 'lihat'));
  const pengaturanItems = MENU_PENGATURAN.filter((m) => cekIzin(user.peran, m.fitur, 'lihat'));
  const isAdminMode = user.is_admin_pusat;

  return (
    <DashboardContext.Provider value={{ user, refreshUser: loadSession }}>
      <div className="min-h-screen flex bg-[#f8f7f3] text-stone-900">
        <aside
          className={`w-60 shrink-0 px-4 py-5 flex flex-col justify-between ${
            isAdminMode
              ? 'bg-[#17191c] text-stone-200 border-r border-stone-800'
              : 'bg-white border-r border-[#e6e4dd]'
          }`}
        >
          <div>
            <Link
              href={isAdminMode ? '/dashboard/admin-pusat' : '/dashboard'}
              className="flex items-center gap-2.5 px-2 mb-5"
            >
              <div className="h-8 w-8 rounded-lg bg-[#0f766e] flex items-center justify-center text-white">
                {isAdminMode ? <ShieldCheck className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              </div>
              <div>
                <div className={`text-base font-bold tracking-tight ${isAdminMode ? 'text-white' : 'text-stone-900'}`}>
                  Gomail
                </div>
                {!isAdminMode && user.organisasi_nama && (
                  <div className="text-[11px] text-stone-500 truncate max-w-[140px]">
                    {user.organisasi_nama}
                  </div>
                )}
              </div>
            </Link>

            {isAdminMode && (
              <div className="px-2 mb-5">
                <span className="inline-block rounded-md bg-amber-400/15 border border-amber-400/30 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                  Mode admin pusat
                </span>
              </div>
            )}

            <nav className="space-y-5">
              {isAdminMode ? (
                <Suspense fallback={null}>
                  <AdminPusatNav pathname={pathname} />
                </Suspense>
              ) : (
                <>
                  <div className="space-y-1">{MENU_UTAMA.map(renderLink)}</div>

                  {kirimItems.length > 0 && (
                    <div>
                      <div className="px-3.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Kirim
                      </div>
                      <div className="space-y-1">{kirimItems.map(renderLink)}</div>
                    </div>
                  )}

                  {pengaturanItems.length > 0 && (
                    <div>
                      <div className="px-3.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Pengaturan
                      </div>
                      <div className="space-y-1">{pengaturanItems.map(renderLink)}</div>
                    </div>
                  )}
                </>
              )}
            </nav>
          </div>

          <div className={`pt-4 border-t space-y-2 ${isAdminMode ? 'border-stone-800' : 'border-[#e6e4dd]'}`}>
            <div className="px-2">
              <div className={`text-xs font-semibold truncate ${isAdminMode ? 'text-white' : 'text-stone-800'}`}>
                {user.nama}
              </div>
              <div className={`text-[11px] truncate ${isAdminMode ? 'text-stone-400' : 'text-stone-500'}`}>
                {user.email}
              </div>
              <span
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  isAdminMode ? 'bg-stone-800 text-stone-300' : 'bg-stone-100 text-stone-700'
                }`}
              >
                {labelPeran(user.peran)}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <Link
                href="/dashboard/keamanan"
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                  pathname === '/dashboard/keamanan'
                    ? isAdminMode
                      ? 'bg-white/10 text-white font-medium'
                      : 'bg-[#e6f4f1] text-[#0f5a53] font-medium'
                    : isAdminMode
                      ? 'text-stone-400 hover:bg-white/5 hover:text-stone-200'
                      : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Keamanan Akun</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-left w-full ${
                  isAdminMode
                    ? 'text-stone-400 hover:bg-white/5 hover:text-stone-200'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-8 py-7 overflow-x-auto">{children}</main>
      </div>
    </DashboardContext.Provider>
  );
}
