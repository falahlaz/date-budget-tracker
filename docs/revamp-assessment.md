# Revamp & assessment fitur

Catatan ini merangkum apa yang diubah di revamp UI, lalu daftar hal yang sebaiknya
dibenahi sebelum (dan sesudah) aplikasi dibuka untuk umum. Urutannya berdasarkan
prioritas.

---

## Yang sudah dikerjakan di revamp ini

### Tampilan

| Sebelum | Sesudah |
|---|---|
| Tiga font (Fraunces serif, Public Sans, IBM Plex Mono); label huruf kapital mono ala struk | Satu font, **Plus Jakarta Sans**, label pakai huruf biasa, angka tetap tabular |
| Palet "Periwinkle & Butter", sudut 6–28px, kesannya formal | Palet "Iris & Sunshine": violet yang lebih hidup, kuning hangat untuk weekend, sudut lebih bulat (8–32px), bayangan lebih lembut |
| Angka utama Home langsung di latar | **Kartu hero bergradasi** dengan pill status *Aman / Mepet / Over*, jadi status tidak cuma dibaca dari warna |
| Bar navigasi bawah menempel di tepi layar, tombol + di ujung kanan | **Bar navigasi melayang** dengan tombol aksi utama di tengah (Catat atau Setor). Di tabungan, *Tarik* tetap sekali tap |
| Layout HP dipakai juga di desktop | **Sidebar di layar lebar** (≥1024px), plus akses langsung ke Tagihan, Piutang, dan Pengaturan |
| Nama dompet di header kepotong jadi "Pe…" | Pemilih dompet berbentuk pill dan punya baris sendiri |
| Titik warna kategori | **Ikon kategori** di tile berwarna (pakai field `icon` yang selama ini disimpan tapi belum pernah ditampilkan) |
| Judul Home "Hari ini" | Sapaan "Halo, {nama} 👋" |
| Akun baru disambut deretan "Rp 0" | Akun yang belum punya budget cuma lihat kartu onboarding "Yuk, set budget" |
| Pengaturan cuma berisi kategori, tema, dan password | Ada kartu profil, plus menu ke Tagihan, Piutang, dan Budget (sebelumnya di HP cuma bisa dibuka lewat kartu di Home) |

Mode gelap ikut didesain ulang (latarnya lebih dalam, `#0F1020`), dan semua komponen
dasar (button, chip, input, sheet, segmented, empty state) ikut berubah. Karena itu
semua layar, termasuk yang tidak disentuh langsung, ikut tampil baru.

Satu bug lama ikut dibereskan: baris transaksi tanpa tanggal (di halaman Minggu) dulu
diawali "·" nyasar.

### Fitur: pendaftaran mandiri

- `POST /api/auth/register`: bikin akun lengkap dengan dompet dan kategori default
  (sama seperti CLI), lalu langsung login.
- `GET /api/auth/config`: halaman login pakai ini untuk tahu perlu menampilkan link
  "Daftar" atau tidak.
- Dikunci flag **`ALLOW_REGISTRATION`** (default `false`), jadi deploy pribadi yang
  di-upgrade tidak tiba-tiba terbuka untuk umum. **Nyalakan flag ini di server publik.**
- Kena rate limit yang sama dengan login (5 percobaan per 15 menit per IP).
- Halaman `/login` dan `/register` baru, dengan tombol tampilkan/sembunyikan password.

---

## Assessment: yang perlu dibenahi

### P0: wajib sebelum dibuka untuk umum

1. **Lupa password / reset lewat email.** Saat ini tidak ada jalan keluar kalau user
   lupa password, kecuali admin mengubahnya lewat database. Butuh layanan email
   (Resend, SES, Mailgun) dan token reset sekali pakai.
2. **Verifikasi email.** Tanpa ini siapa pun bisa daftar pakai email orang lain, dan
   pendaftaran massal oleh bot cuma ditahan rate limit per IP. Pertimbangkan juga
   CAPTCHA (Cloudflare Turnstile gratis dan cocok dengan setup Cloudflare Tunnel yang
   sudah ada).
3. **Hapus akun & ekspor data.** Wajib secara etika dan relevan dengan UU PDP: user
   harus bisa mengunduh datanya (CSV/JSON) dan menghapus akunnya sendiri.
4. **Timezone per user.** `APP_TZ` berlaku untuk seluruh server. User di WITA/WIT
   (Bali, Makassar, Papua) akan dapat "hari ini" yang salah 1–2 jam setiap malam, dan
   transaksi bisa masuk ke hari atau minggu yang salah. Simpan timezone di tabel `users`
   dan teruskan ke `ClockService` per request.
5. **Edit profil.** Belum ada endpoint untuk mengganti nama tampilan atau email, padahal
   nama sekarang muncul di sapaan Home.
6. **Halaman legal.** Kebijakan privasi dan syarat penggunaan, minimal satu halaman
   statis yang di-link dari halaman daftar.

### P1: bikin user betah

1. **Onboarding 3 langkah.** Konsep "jatah harian → sisa jadi budget weekend" itu unik
   tapi tidak langsung kebaca. Wizard singkat (jelaskan konsepnya → isi budget →
   catat transaksi pertama) akan menurunkan jumlah user yang langsung berhenti.
2. **Pengingat tagihan & push notification.** Sudah PWA, jadi Web Push bisa dipakai
   untuk "Netflix jatuh tempo besok" atau "sisa jatah hari ini tinggal 20%".
3. **Tabel "Per minggu" di halaman Bulan** masih scroll ke samping di HP (kolom
   Weekend/Sisa kepotong). Lebih enak dijadikan daftar kartu per minggu.
4. **Hari weekend yang bisa diatur.** Weekend sekarang dikunci Sabtu–Minggu. Pekerja
   shift atau retail butuh hari libur yang lain.
5. **Tanggal merah.** Libur nasional sekarang dihitung hari kerja biasa. Bisa pakai
   daftar libur nasional statis per tahun.
6. **Konsistensi bahasa.** Copy masih campur "lo" ("Catat tagihan bulanan lo") dan
   "kamu/-mu". Pilih satu. Untuk publik, "kamu" lebih aman.
7. **Nominal cepat di Quick Add.** Chip seperti "15rb / 25rb / 50rb", atau nominal
   terakhir di tempat yang sama, biar pencatatan makin cepat.
8. **Nama & identitas produk.** "budget-tracker" terlalu generik untuk dipublikasikan
   (susah dicari dan susah diingat). Nama, logo, dan ikon PWA perlu diputuskan.

### P2: pembeda & pertumbuhan

1. **Dompet bersama (pasangan).** Ini aplikasi *date budget*, jadi dua orang berbagi
   satu dompet kencan adalah kasus pakai yang paling alami.
2. **Budget per kategori.** Misalnya "Ngopi maks Rp 300rb/bulan" dengan peringatan.
3. **Transaksi berulang** untuk pengeluaran rutin non-tagihan.
4. **Landing page publik** di `/` untuk pengunjung yang belum login, berisi penjelasan
   konsep, screenshot, dan tombol daftar.
5. **Analytics yang menghormati privasi** (Plausible/Umami) untuk tahu fitur mana yang
   dipakai.
6. **i18n (Inggris)** kalau target pasarnya mau dibuka lebih luas.

### Catatan teknis

- Test e2e `budgets-categories › archives a category…` **sudah gagal sebelum revamp
  ini**. Test itu memakai tanggal "kemarin" dari jam asli, sementara harness memakai jam
  yang dipatok, jadi hasilnya tergantung tanggal saat test dijalankan.
- `resetDatabase` di harness e2e menghapus **semua** tabel di DB yang dipakai. Pastikan
  `DATABASE_URL` waktu `test:e2e` tidak pernah menunjuk ke DB yang berisi data asli
  (misalnya tambahkan guard yang menolak jalan kalau nama DB tidak berakhiran `_test`).
- Multi-user berarti `storage/` (foto struk) bakal tumbuh cepat. Sebaiknya pindah ke
  object storage (R2/S3). Abstraksi `StorageService` sudah siap untuk itu.
