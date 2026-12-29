# Rancangan lengkap aplikasi broadcast email

19 Des 2026 · CEE

> Konversi dari PDF "Rancangan lengkap aplikasi broadcast email". Tangkapan layar ada di folder `gambar/`. **Buka file gambarnya sebelum membuat UI layar terkait.** Semua angka dan nama di gambar adalah data contoh, dan "Nama Produk" adalah nama sementara.

Aplikasi web terpisah dari iConnect, khusus untuk mengirim email massal dengan variabel personal, dokumen otomatis (PDF atau Word), kode QR, dan absensi acara. Satu sistem dipakai banyak organisasi dengan data yang terpisah. Dokumen ini menyatukan keputusan, rancangan layar berikut tangkapan layarnya, dan ringkasan database.

## Tujuan dan ruang lingkup

Aplikasi ini menggantikan pengiriman broadcast email yang kini ada di menu Email iConnect. Pengguna mengunggah daftar penerima, menulis email dengan variabel, melampirkan dokumen yang dibuat otomatis untuk tiap penerima, lalu memantau hasilnya.

Termasuk:
- Pengiriman email massal dari akun Gmail pribadi, Google Workspace, atau SMTP domain sendiri
- Template email dan variabel personal (nama, nomor, instansi, tanggal, dan kolom lain dari file)
- Dokumen untuk ratusan sampai ribuan penerima, dengan dua cara membuat: desain bebas di atas gambar latar (misalnya slide PowerPoint), atau template Word (.docx)
- Keluaran PDF, Word, atau keduanya
- Kode QR atau barcode dengan tujuan yang bisa diatur: verifikasi keaslian, absensi acara, atau identitas
- Banyak organisasi dengan data terpisah, halaman admin pusat, dan dashboard

Tidak termasuk: WhatsApp, inbox balasan, dan fitur CRM. Itu tetap di iConnect.

## Peran dan akses

| Peran | Cakupan | Bisa melakukan |
|---|---|---|
| Admin pusat | Seluruh platform | Membuat dan menonaktifkan organisasi, mengatur kuota. Tidak bisa membaca isi email atau daftar penerima. Setiap tindakannya tercatat di log audit. |
| Admin organisasi | Satu organisasi | Mengelola anggota, pengirim, dan semua menu |
| Desainer | Satu organisasi | Membuat template email dan dokumen |
| Pengirim | Satu organisasi | Menjalankan kampanye dengan template yang sudah ada |
| Pelihat | Satu organisasi | Melihat dashboard dan riwayat |

## Arsitektur

Satu aplikasi web, satu database, dan satu antrean kerja dipakai bersama oleh semua organisasi. Pekerjaan berat dijalankan di latar belakang agar halaman tetap ringan.

| Komponen | Tugas |
|---|---|
| Aplikasi web | Semua layar di bagian berikut, dan API-nya |
| Database PostgreSQL | Data semua organisasi dalam satu skema, dipisah dengan row-level security |
| Antrean dan worker | Membuat dokumen (PDF dan Word) dan mengirim email dengan jeda yang diatur |
| Penyimpanan objek | File penerima, gambar latar, file Word, dan dokumen hasil, dipisah per organisasi |
| Penyedia email | Gmail dan Google Workspace lewat OAuth, atau server SMTP milik organisasi |
| Penyimpanan rahasia | Kunci untuk mengenkripsi sandi dan token pengirim |

PDF untuk desain bebas dibuat langsung di server dari gambar latar dan posisi teks, sehingga cepat. File Word diisi variabelnya lalu diubah ke PDF dengan LibreOffice, yang lebih lambat, beberapa detik per file.

## Alur kerja dan rancangan layar

Menu di sisi kiri berurutan sesuai alur kerja: Beranda, lalu **Kirim** (Kirim Email, Template Email, Dokumen, Riwayat), lalu **Pengaturan** (Pengirim, Absensi, Anggota). Admin pusat punya tampilan sendiri.

### 1. Beranda
Dashboard organisasi: empat angka utama (email terkirim, gagal, dokumen terbit, dokumen diverifikasi), grafik pengiriman 30 hari, sisa kuota tiap pengirim, kampanye terbaru, dan daftar hal yang perlu perhatian.

![Beranda](gambar/01-beranda.jpg)

### 2. Kirim Email, langkah 1: penerima
Unggah file Excel atau CSV. Sistem menghitung email valid, salah format, dan duplikat, lalu pengguna memasangkan kolom file dengan variabel.

![Penerima](gambar/02-kirim-penerima.jpg)

### 3. Kirim Email, langkah 2: pengirim
Pengguna memilih akun pengirim. Sisa kuota harian ditampilkan, dan jika tidak cukup untuk jumlah penerima, sistem memberi tahu bahwa sisanya dikirim keesokan harinya.

![Pengirim kampanye](gambar/03-kirim-pengirim.jpg)

### 4. Kirim Email, langkah 3: isi email
Subjek dan isi ditulis di editor dengan variabel yang bisa disisipkan. Pratinjau di kanan menunjukkan email seperti yang diterima satu penerima.

![Isi email](gambar/04-kirim-isi-email.jpg)

### 5. Kirim Email, langkah 4: dokumen
Pengguna memilih apakah email membawa dokumen, memilih dokumennya, menentukan nama file, dan memilih lampiran atau tautan unduh.

![Dokumen kampanye](gambar/05-kirim-dokumen.jpg)

### 6. Kirim Email, langkah 5: review dan kirim
Daftar pemeriksaan, email uji ke diri sendiri, pilihan kirim sekarang atau terjadwal, dan ringkasan kampanye sebelum menekan kirim.

![Review](gambar/06-kirim-review.jpg)

### 7. Template Email
Galeri template yang bisa dipakai ulang di banyak kampanye.

![Template email](gambar/07-template-email.jpg)

### 8. Dokumen: daftar
Dua cara membuat dokumen: desain bebas di atas gambar latar, atau template Word. Di bawahnya tabel semua dokumen milik organisasi.

![Daftar dokumen](gambar/08-dokumen-daftar.jpg)

### 9. Dokumen dari template Word
Variabel dibaca otomatis dari penanda `{{nama}}` di file Word dan dicocokkan dengan kolom penerima. Kode QR dipasang lewat gambar yang teks alternatifnya `{{qr_verifikasi}}`. Pengguna memilih hasil PDF, Word, atau keduanya, dan sistem memeriksa font serta variabel yang belum punya kolom.

![Template Word](gambar/09-dokumen-template-word.jpg)

### 10. Editor desain bebas
Pengguna mengunggah gambar latar (misalnya slide PowerPoint yang diekspor), lalu menaruh teks variabel dan kode QR di posisi yang diinginkan.

![Editor desain bebas](gambar/10-editor-desain-bebas.jpg)

### 11. Halaman verifikasi (ponsel)
Halaman publik yang terbuka saat QR dipindai. Menampilkan apakah dokumen sah beserta data minimal penerima, dan menyediakan tombol laporan jika mencurigakan.

![Verifikasi](gambar/11-verifikasi-ponsel.jpg)

### 12. Riwayat
Daftar semua kampanye dengan status dan filter.

![Riwayat](gambar/12-riwayat.jpg)

### 13. Detail kampanye
Progres pengiriman, pengaturan yang dipakai, dan daftar penerima yang gagal beserta alasannya, dengan pilihan mencoba ulang.

![Detail kampanye](gambar/13-detail-kampanye.jpg)

### 14. Pengirim
Daftar akun pengirim dengan status verifikasi dan kuota, serta form untuk menambah pengirim baru (Gmail pribadi, Google Workspace, atau SMTP).

![Pengirim](gambar/14-pengirim.jpg)

### 15. Absensi
Daftar acara, rekap kehadiran, tautan halaman pindai untuk panitia, dan pindai terakhir.

![Absensi](gambar/15-absensi.jpg)

### 16. Halaman pindai panitia (ponsel)
Panitia memindai QR peserta. Hasil terakhir dan jumlah kehadiran tampil langsung, dengan opsi memasukkan kode manual.

![Pindai panitia](gambar/16-pindai-panitia-ponsel.jpg)

### 17. Anggota
Daftar anggota dan peran, form undangan, dan penjelasan singkat tiap peran.

![Anggota](gambar/17-anggota.jpg)

### 18. Admin pusat
Tampilan khusus pengelola platform: organisasi, pemakaian terhadap kuota, dan log audit. Admin pusat tidak dapat membaca isi email atau daftar penerima.

![Admin pusat](gambar/18-admin-pusat.jpg)

## Aturan fitur

### Pengirim
- Sandi dan token disimpan terenkripsi dan tidak pernah ditampilkan lagi.
- Pengirim baru berstatus Belum diverifikasi sampai email uji berhasil terkirim.
- Kuota dan jeda antar email dicatat per pengirim. Batas harian yang dipakai sebagai acuan: sekitar 500 untuk Gmail pribadi dan sekitar 2.000 untuk Google Workspace. Angka ini perkiraan dan perlu dicek ke penyedia.
- Halaman Pengirim menampilkan hasil pengecekan SPF, DKIM, dan DMARC domain.
- Login Gmail lewat OAuth membutuhkan verifikasi aplikasi oleh Google. SMTP tetap disediakan sebagai cadangan.

### Dokumen
- **Desain bebas:** gambar latar diunggah, lalu teks variabel dan QR diletakkan di editor. Font bisa diunggah dan disematkan ke PDF.
- **Template Word:** file .docx berisi penanda `{{variabel}}`. Sistem mendeteksi variabel otomatis. Hasil bisa PDF, Word, atau keduanya.
- Setiap simpan membuat versi baru. Kampanye mengunci versi yang dipakai, sehingga dokumen lama selalu bisa dibuat ulang sama persis.
- Nomor dokumen dibuat otomatis dengan pola yang diatur, misalnya `SERT/K3/{urut}/{bulan}/{tahun}`.
- Untuk ribuan penerima, dokumen dikirim sebagai tautan unduh supaya email tetap ringan.

### Barcode dan QR

| Tujuan | Isi kode | Yang terjadi saat dipindai |
|---|---|---|
| Verifikasi | Kode acak yang tidak bisa ditebak | Membuka halaman verifikasi publik. Dokumen yang dicabut tampil sebagai tidak berlaku. |
| Absensi | Kode peserta | Kehadiran dicatat di halaman pindai panitia. Pindai kedua untuk orang yang sama ditolak. |
| Identitas | Nilai dari satu variabel (QR atau Code128) | Dibaca apa adanya oleh alat pemindai pengguna |

### Pengiriman
- Penerima yang email-nya salah format, duplikat, atau ada di daftar tekan dilewati dengan alasan yang terlihat.
- Kegagalan sementara dicoba ulang otomatis. Kegagalan tetap ditandai dan bisa dicoba ulang manual dari halaman detail kampanye.

## Database

PostgreSQL dengan satu skema bersama. Setiap tabel data memuat `organisasi_id`, dan row-level security memastikan satu organisasi tidak bisa membaca data organisasi lain. Rancangan lengkap tiap tabel ada di dokumen "Rancangan database aplikasi broadcast email".

| Kelompok | Tabel |
|---|---|
| Organisasi dan akses | `organisasi`, `pengguna`, `keanggotaan`, `undangan`, `paket` |
| Pengirim | `pengirim`, `pengirim_pemakaian_harian` |
| Template dan dokumen | `template_email`, `dokumen`, `dokumen_versi`, `dokumen_variabel`, `dokumen_barcode`, `penomoran`, `font`, `berkas` |
| Kampanye dan penerima | `impor_file`, `kampanye`, `kampanye_penerima`, `percobaan_kirim`, `daftar_tekan` |
| Verifikasi, absensi, audit | `dokumen_terbit`, `acara`, `kehadiran`, `audit_log` |

## Keamanan dan privasi

- **Rahasia pengirim:** dienkripsi dengan kunci di penyimpanan rahasia, dan tidak pernah dikembalikan oleh API.
- **Pemisahan organisasi:** row-level security di database, ditambah kunci asing yang membawa `organisasi_id`.
- **Admin pusat:** tidak membuka isi email dan daftar penerima. Akses ke data organisasi hanya lewat fungsi khusus yang menulis log audit.
- **Halaman verifikasi publik:** hanya menampilkan data minimal (nama, kegiatan, nomor, penerbit, tanggal), bukan email atau data lain penerima.
- **Data pribadi penerima:** dihapus atau dianonimkan setelah masa simpan yang dipilih organisasi. Kode verifikasi tetap ada supaya dokumen lama masih bisa diperiksa.
- **Kredensial lama:** sandi SMTP yang pernah muncul polos di issue lama harus dianggap bocor, diganti, dan tidak disalin ke aplikasi baru.

## Tahapan yang disarankan

| Tahap | Isi | Hasil yang bisa dicoba |
|---|---|---|
| 1. Fondasi | Organisasi, login, peran, anggota, admin pusat | Organisasi bisa dibuat dan anggota bisa masuk |
| 2. Email dasar | Pengirim SMTP, penerima, template, kampanye, riwayat | Kirim email massal dengan variabel |
| 3. Dokumen | Desain bebas, template Word, PDF dan Word, tautan unduh | Kirim email dengan dokumen personal |
| 4. QR dan absensi | Verifikasi publik, acara, halaman pindai | Sertifikat berkode QR yang bisa diverifikasi |
| 5. Pengirim Google | Gmail dan Workspace lewat OAuth, pengecekan DNS | Pilihan pengirim lengkap |
| 6. Dashboard dan penyempurnaan | Dashboard, jadwal kirim, retensi data | Siap dipakai banyak organisasi |

Lama tiap tahap belum diperkirakan. Itu perlu disepakati dengan tim setelah ruang lingkup dikunci.

## Risiko

| Risiko | Dampak | Penanganan |
|---|---|---|
| Email masuk spam atau akun dibatasi penyedia | Kampanye tidak sampai | Batas harian dan jeda per pengirim, cek SPF, DKIM, DMARC, email uji wajib disarankan |
| Verifikasi OAuth Google memakan waktu | Pilihan Gmail tertunda | Mulai dengan SMTP, ajukan verifikasi sejak awal |
| File Word memakai font yang tidak ada di server | Tampilan PDF berbeda | Pemeriksaan font sebelum dipakai, font unggahan |
| Pembuatan Word ke PDF lambat untuk ribuan file | Kampanye lama | Diproses antrean, perkiraan waktu ditampilkan di langkah review |
| Kebocoran data antar organisasi | Pelanggaran privasi | Row-level security, kunci asing berpasangan, uji isolasi otomatis |

## Keputusan terbuka

- Nama produk dan domain aplikasi.
- Masa simpan data penerima setelah kampanye selesai.
- Perlu atau tidak pelacakan email dibuka dan tautan diklik.
- Satu server untuk semua organisasi, atau organisasi besar mendapat database terpisah.
- Login dengan email dan sandi, atau akun Google organisasi.
- Model paket dan batas pemakaian per organisasi.
