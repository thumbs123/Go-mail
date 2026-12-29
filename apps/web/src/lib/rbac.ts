export type PeranOrganisasi =
  | 'admin_organisasi'
  | 'desainer'
  | 'pengirim'
  | 'pelihat';

export type PeranPengguna = PeranOrganisasi | 'admin_pusat';

export type FiturMenu =
  | 'beranda'
  | 'kirim'
  | 'template'
  | 'dokumen'
  | 'riwayat'
  | 'pengirim'
  | 'absensi'
  | 'anggota'
  | 'admin_pusat';

export interface HakFitur {
  lihat: boolean;
  kelola: boolean;
}

const MATRIKS_PERAN: Record<PeranPengguna, Record<FiturMenu, HakFitur>> = {
  admin_pusat: {
    beranda: { lihat: false, kelola: false },
    kirim: { lihat: false, kelola: false }, // Admin pusat tidak membaca isi email/penerima
    template: { lihat: false, kelola: false },
    dokumen: { lihat: false, kelola: false },
    riwayat: { lihat: false, kelola: false },
    pengirim: { lihat: false, kelola: false },
    absensi: { lihat: false, kelola: false },
    anggota: { lihat: false, kelola: false },
    admin_pusat: { lihat: true, kelola: true },
  },
  admin_organisasi: {
    beranda: { lihat: true, kelola: true },
    kirim: { lihat: true, kelola: true },
    template: { lihat: true, kelola: true },
    dokumen: { lihat: true, kelola: true },
    riwayat: { lihat: true, kelola: true },
    pengirim: { lihat: true, kelola: true },
    absensi: { lihat: true, kelola: true },
    anggota: { lihat: true, kelola: true },
    admin_pusat: { lihat: false, kelola: false },
  },
  desainer: {
    beranda: { lihat: true, kelola: false },
    kirim: { lihat: false, kelola: false },
    template: { lihat: true, kelola: true },
    dokumen: { lihat: true, kelola: true },
    riwayat: { lihat: true, kelola: false },
    pengirim: { lihat: false, kelola: false },
    absensi: { lihat: false, kelola: false },
    anggota: { lihat: false, kelola: false },
    admin_pusat: { lihat: false, kelola: false },
  },
  pengirim: {
    beranda: { lihat: true, kelola: false },
    kirim: { lihat: true, kelola: true },
    template: { lihat: true, kelola: false },
    dokumen: { lihat: true, kelola: false },
    riwayat: { lihat: true, kelola: true },
    pengirim: { lihat: true, kelola: false },
    absensi: { lihat: true, kelola: true },
    anggota: { lihat: false, kelola: false },
    admin_pusat: { lihat: false, kelola: false },
  },
  pelihat: {
    beranda: { lihat: true, kelola: false },
    kirim: { lihat: false, kelola: false },
    template: { lihat: true, kelola: false },
    dokumen: { lihat: false, kelola: false },
    riwayat: { lihat: true, kelola: false },
    pengirim: { lihat: false, kelola: false },
    absensi: { lihat: true, kelola: false },
    anggota: { lihat: false, kelola: false },
    admin_pusat: { lihat: false, kelola: false },
  },
};

export function cekIzin(
  peran: PeranPengguna,
  fitur: FiturMenu,
  aksi: 'lihat' | 'kelola' = 'lihat'
): boolean {
  const row = MATRIKS_PERAN[peran];
  if (!row) return false;
  return Boolean(row[fitur]?.[aksi]);
}

export function labelPeran(peran: string): string {
  switch (peran) {
    case 'admin_pusat':
      return 'Admin pusat';
    case 'admin_organisasi':
      return 'Admin organisasi';
    case 'desainer':
      return 'Desainer';
    case 'pengirim':
      return 'Pengirim';
    case 'pelihat':
      return 'Pelihat';
    default:
      return peran;
  }
}
