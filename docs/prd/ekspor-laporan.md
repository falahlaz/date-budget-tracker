# PRD — Ekspor Laporan (CSV & PDF)

**Versi dokumen:** 1.0
**Tanggal:** 2026-12-03
**Issue:** falahlaz/date-budget-tracker#32
**Bergantung pada:** falahlaz/date-budget-tracker#30 (Fondasi Premium). Berkaitan dengan falahlaz/date-budget-tracker#26 (Hapus akun & ekspor data) dan falahlaz/date-budget-tracker#31 (Dompet bersama)
**Owner:** Falah
**Status:** Draft, menunggu review
**Bahasa dokumen:** Indonesia (prose) + English (identifier, schema, API, code)

---

## 0. Cara baca dokumen ini

- **§4 (Isi & format)** dan **§6 (API contract)** bersifat **NORMATIF**.
- Ekspor **TIDAK BOLEH** menghitung ulang angka apa pun. Semua angka di PDF berasal dari service laporan yang sama dengan yang dipakai layar Bulan (`ReportsService`, `SavingsReportService`). Angka di PDF dan di layar **HARUS** identik sampai rupiah terakhir.
- Kata **HARUS / WAJIB** = MUST. **SEBAIKNYA** = SHOULD. **BOLEH** = MAY.

---

## 1. Konteks & Masalah

Data keuangan user saat ini hanya bisa dilihat di dalam app. User yang serius ingin:

- **Mengolah sendiri** transaksinya di Excel atau Google Sheets: gabung dengan catatan lain, bikin pivot, atau hitung pajak.
- **Menyimpan atau mengirim rekap bulanan** yang rapi, misalnya ke pasangan, untuk arsip pribadi, atau sebagai bahan evaluasi akhir bulan.

## 2. Batas dengan falahlaz/date-budget-tracker#26 (penting)

| | #26: Ekspor data | #32: Ekspor laporan (dokumen ini) |
|---|---|---|
| Tujuan | Portabilitas data, hak user (UU PDP) | Kenyamanan dan laporan siap pakai |
| Format | JSON lengkap, semua tabel milik user | CSV transaksi yang bisa difilter, PDF rekap bulanan |
| Harga | **Gratis, selalu** | **Premium** |

Hak user untuk membawa datanya **tidak boleh** dikunci di balik pembayaran. Yang dijual di sini adalah *format yang rapi dan siap pakai*, bukan akses ke data.

> **Catatan untuk #26:** checklist #26 menyebut "idealnya juga CSV untuk transaksi". Usulannya, #26 cukup JSON, dan CSV pindah ke dokumen ini. JSON sudah memenuhi syarat format yang bisa dibaca mesin. Perlu dikonfirmasi oleh owner sebelum #26 dikerjakan (lihat keputusan terbuka D1).

## 3. Goals & Non-Goals

**Goals**

1. CSV transaksi yang **langsung terbuka benar** di Excel (locale Indonesia maupun Inggris) dan di Google Sheets, termasuk karakter non-ASCII seperti "Kopi Kenangan – Senopati" dan emoji di catatan.
2. PDF rekap bulanan untuk dompet **Date Budget** dan **Tabungan** dengan angka yang identik dengan layar Bulan.
3. Tidak ada file yang disimpan di server. Semua dibuat di memori lalu di-stream, sama seperti filosofi scan struk.

**Non-Goals (v1)**

- Format `.xlsx`. CSV sudah cukup, dan `.xlsx` butuh dependency besar.
- Ekspor terjadwal yang dikirim lewat email ("kirim rekap tiap tanggal 1"). Kandidat v2 setelah layanan email dari #24 tersedia.
- PDF rentang beberapa bulan atau tahunan. Kandidat v2, bisa memakai data dari falahlaz/date-budget-tracker#34 (Insight & tren).
- Impor CSV.
- Ekspor tagihan dan pinjaman sebagai dokumen terpisah. Transaksi pembayarannya tetap ikut di CSV transaksi.

---

## 4. Isi & format (NORMATIF)

### 4.1 CSV transaksi

**Encoding & struktur**

- UTF-8 **dengan BOM** (`EF BB BF`). Tanpa BOM, Excel di Windows membaca UTF-8 sebagai ANSI dan nama tempat jadi rusak.
- Baris diakhiri `CRLF`. Quoting mengikuti RFC 4180: field yang mengandung pemisah, `"`, atau baris baru dibungkus `"`, dan `"` di dalamnya ditulis dobel.
- **Pemisah** bisa dipilih:
  - `semicolon` (`;`, cocok untuk Excel dengan region Indonesia, yang memakai koma sebagai desimal)
  - `comma` (`,`, cocok untuk Excel region Inggris dan Google Sheets)

  Default di UI: `semicolon` kalau `navigator.language` diawali `id`, selain itu `comma`. Pilihan terakhir diingat di `localStorage` (preferensi tampilan, bukan state akun).
- Nama file: `tanggal-tua_transaksi_{from}_{to}.csv`, misalnya `tanggal-tua_transaksi_2026-10_2026-12.csv`.

**Kolom** (urutan tetap, header berbahasa Indonesia):

| # | Header | Isi | Contoh |
|---|---|---|---|
| 1 | `tanggal` | `occurredOn`, `YYYY-MM-DD` | `2026-12-03` |
| 2 | `dompet` | nama dompet | `Kencan` |
| 3 | `jenis` | label Indonesia dari `kind` (§4.1.1) | `Pengeluaran` |
| 4 | `arah` | `Masuk` / `Keluar` | `Keluar` |
| 5 | `kategori` | nama kategori, kosong kalau tidak ada | `Makan` |
| 6 | `tempat` | `merchant` apa adanya | `Kopi Kenangan` |
| 7 | `metode` | label Indonesia dari `paymentMethod` | `QRIS` |
| 8 | `nominal` | integer rupiah **positif**, tanpa pemisah ribuan | `45000` |
| 9 | `nominal_bertanda` | `nominal` dengan tanda: negatif untuk Keluar, positif untuk Masuk | `-45000` |
| 10 | `catatan` | `note` | `ultah Rani` |
| 11 | `dompet_lawan` | untuk transfer: nama dompet lawannya | `Tabungan` |
| 12 | `dicatat_oleh` | nama pencatat (dompet bersama, #31). Kosong kalau tidak relevan | `Rani` |
| 13 | `id` | id transaksi, untuk rekonsiliasi | `1834` |

- `nominal` dan `nominal_bertanda` **HARUS** integer murni (tanpa `Rp`, titik, atau desimal), supaya Excel di locale mana pun membacanya sebagai angka dan `SUM` langsung bisa dipakai.
- Transaksi yang di-soft-delete (`deletedAt` terisi) **TIDAK** ikut.
- Urutan baris: `occurredOn ASC`, lalu `id ASC`. Ini deterministik, jadi ekspor yang sama dua kali menghasilkan file byte-identik.
- Kolom 12 selalu ada meskipun #31 belum rilis, supaya format file tidak berubah nanti.

**4.1.1 Label `jenis`**

| `kind` | Label |
|---|---|
| `SPEND` | Pengeluaran |
| `INCOME` | Pemasukan |
| `DEPOSIT` | Setor |
| `WITHDRAW` | Tarik |
| `TRANSFER_IN` | Transfer masuk |
| `TRANSFER_OUT` | Transfer keluar |
| `LOAN_OUT` | Pinjamkan |
| `LOAN_IN` | Pinjaman kembali |

Label diambil dari satu sumber yang sama dengan UI (kalau sudah ada di client, pindahkan ke modul bersama atau duplikasi dengan test yang memastikan keduanya sama).

**4.1.2 Keamanan: CSV/formula injection (WAJIB)**

Kolom teks bebas (`dompet`, `kategori`, `tempat`, `catatan`, `dompet_lawan`, `dicatat_oleh`) yang **diawali** `=`, `+`, `-`, `@`, tab, atau carriage return **HARUS** diberi prefiks `'`. Tanpa ini, catatan seperti `=HYPERLINK("http://…")` akan dieksekusi sebagai formula saat file dibuka. Ini relevan terutama untuk dompet bersama, di mana isi catatan ditulis orang lain.

Kolom angka (`nominal_bertanda` yang diawali `-`) **TIDAK** diberi prefiks, karena nilainya selalu dihasilkan server dari integer.

### 4.2 PDF rekap bulanan: dompet Date Budget

A4 portrait, bahasa Indonesia, font Plus Jakarta Sans (OFL) yang di-embed. Angka memakai tabular figures dan format `Rp 1.240.000`.

**Halaman 1: Ringkasan**

1. **Header:** logo Tanggal Tua, nama dompet, periode ("Desember 2026"), dan "Dibuat {tanggal jam} WIB". Untuk dompet bersama: "Dompet bersama {A} & {B}".
2. **Kartu ringkasan:** Budget bulanan · Carry-in · Pemasukan · Transfer masuk/keluar · Total terpakai · **Carry-out**. Kalau carry-out negatif, tampilkan dengan tanda minus **dan** label `OVER`. Warna bukan satu-satunya penanda (aturan README).
3. **Jatah harian weekday** (`dailyWeekdayRate`).
4. **Tabel per minggu:** Minggu · Tanggal · Budget weekday · Terpakai weekday · Budget weekend · Terpakai weekend · Sisa. Minggu yang negatif diberi label `OVER`.

**Halaman 2: Ke mana uangnya**

5. **Breakdown kategori:** tabel (nama, nominal, %, jumlah transaksi) dengan bar horizontal yang digambar langsung pakai primitif PDF. Recharts tidak dipakai di server.
6. **Tempat paling nguras:** top 10 dari `byMerchant`.
7. **Metode pembayaran:** dari `byPaymentMethod`.
8. **Siapa yang bayar:** hanya untuk dompet bersama (#31), dari `byRecorder`.

**Halaman 3 dan seterusnya: Daftar transaksi**

9. Semua transaksi bulan itu, dikelompokkan per minggu: tanggal, tempat, kategori, metode, nominal, catatan (dipotong 80 karakter).

**Footer setiap halaman:** "Tanggal Tua · {nama dompet} · {periode}" dan "Halaman x dari y".

Bulan tanpa budget tetap bisa diekspor. Bagian 2–4 diganti teks "Belum ada budget untuk bulan ini", lalu bagian 5–9 tetap ditampilkan seperti biasa.

### 4.3 PDF rekap bulanan: dompet Tabungan

1. **Header:** sama dengan §4.2.
2. **Goal:** nama, target, deadline, saldo awal dan akhir bulan, progres (%), target per bulan vs setoran *fresh* bulan ini. Setoran fresh adalah setoran yang **bukan** pelunasan (aturan v2: "A deposit that repays a debt is not progress").
3. **Penarikan bulan ini beserta catatannya**, ditaruh **sebelum** breakdown kategori. Urutan ini disengaja dan mengikuti layar Bulan (tabungan) di README.
4. **Advance yang masih terbuka** di akhir bulan (`outstandingAdvanceAtClose`). Tampilkan sebagai catatan, bukan pengurang saldo.
5. Breakdown kategori penarikan.
6. Daftar semua setoran dan penarikan.

### 4.4 Privasi tampilan

Fitur "sembunyikan saldo" (falahlaz/date-budget-tracker#20) hanya berlaku di layar. PDF **selalu** menampilkan angka asli, karena itu memang tujuan mengekspor. Dialog ekspor menampilkan peringatan singkat: *"PDF ini berisi angka lengkap. Hati-hati saat membagikannya."*

---

## 5. Gratis vs Premium

| | Gratis | Premium |
|---|---|---|
| Ekspor JSON lengkap (#26) | ✅ | ✅ |
| CSV transaksi | ❌ (paywall) | ✅ |
| PDF rekap bulanan | ❌ (paywall) | ✅ |

Tombol ekspor **tetap tampil** untuk user gratis dan membuka paywall dari #30 dengan judul "Ekspor laporan ke Excel & PDF". Paywall menampilkan contoh tangkapan PDF supaya user tahu apa yang didapat.

> **Keputusan terbuka D2:** beri user gratis "rasa" dulu, misalnya PDF **bulan lalu** gratis sekali per bulan? Usulan v1: **tidak**. Batasnya dibuat jelas dulu, lalu diuji setelah ada data konversi.

---

## 6. API contract (NORMATIF)

### 6.1 CSV

```
GET /api/exports/transactions.csv
  ?from=YYYY-MM           wajib
  &to=YYYY-MM             wajib, >= from, rentang maksimal 24 bulan
  &walletId=…             opsional, boleh diulang; tanpa ini = semua dompet yang bisa diakses user
  &kind=…                 opsional, boleh diulang
  &categoryId=…           opsional, boleh diulang
  &delimiter=semicolon|comma   default comma

→ 200  Content-Type: text/csv; charset=utf-8
       Content-Disposition: attachment; filename="tanggal-tua_transaksi_2026-10_2026-12.csv"
       Cache-Control: no-store
→ 402  PREMIUM_REQUIRED (feature: "export")
→ 404  walletId tidak bisa diakses (konvensi yang ada: bukan 403)
→ 422  rentang tidak valid, lebih dari 24 bulan, atau parameter tidak dikenal
```

- Dompet diakses lewat pintu yang sama dengan endpoint lain: `findOwned` sekarang, dan `findAccessible` setelah #31.
- Data diambil dengan **cursor pagination** (batch 1.000 baris) lalu di-stream ke response, supaya memori tetap rata meskipun rentangnya 24 bulan.
- Rentang tanpa transaksi tetap mengembalikan 200 berisi BOM dan header saja.

### 6.2 PDF

```
GET /api/wallets/:walletId/exports/month/:period.pdf

→ 200  Content-Type: application/pdf
       Content-Disposition: attachment; filename="tanggal-tua_{slug-dompet}_{period}.pdf"
       Cache-Control: no-store
→ 402  PREMIUM_REQUIRED
→ 404  dompet tidak bisa diakses
→ 422  period tidak valid atau di masa depan
```

Jenis isi (§4.2 atau §4.3) dipilih dari `wallet.type`.

### 6.3 Batas

- Rate limit: **10 ekspor per menit per user**, dihitung gabungan untuk CSV dan PDF (memakai `@nestjs/throttler` yang sudah ada).
- Ekspor dicatat di log (`userId`, jenis, rentang, durasi, jumlah baris), **tanpa** isi datanya.

---

## 7. Desain teknis

### 7.1 Modul

```
src/modules/exports/
  exports.module.ts
  exports.controller.ts         dua endpoint di §6, dengan @RequiresPremium('export')
  csv/
    csv-writer.ts               fungsi murni: escape, quote, BOM, delimiter, anti formula injection
    transaction-rows.ts         fungsi murni: Transaction + relasi → baris kolom §4.1
  pdf/
    month-document.ts           fungsi murni: MonthReport → model dokumen (section, tabel, teks)
    savings-document.ts         fungsi murni: SavingsMonthReport → model dokumen
    pdf-renderer.ts             satu-satunya file yang menyentuh pdfkit: model dokumen → stream
    fonts/                      PlusJakartaSans-*.ttf + OFL.txt
```

Logikanya dipisah menjadi **builder murni** dan **renderer tipis**, mengikuti pola engine yang sudah ada. Isi dokumen diuji tanpa perlu mem-parse PDF, sementara renderer cukup dites dengan smoke test.

### 7.2 Library PDF

**Pilihan: `pdfkit`.** Library ini JavaScript murni tanpa dependency native, jadi aman di image `node:22-slim`. Ukurannya kecil, mendukung embed TTF, dan mendukung streaming.

Alternatif yang ditolak:

- *Headless Chromium (Playwright/Puppeteer) + HTML:* menambah ratusan MB ke image Docker dan memakan RAM per render. Terlalu berat untuk server kecil di belakang Cloudflare Tunnel.
- *`window.print()` di client:* hasilnya berbeda di setiap browser dan HP, tidak bisa dikunci dengan rapi, dan sulit dites.

### 7.3 Client

- **Halaman Bulan** (kedua tipe dompet): tombol **"Unduh PDF"** di header.
- **Halaman Riwayat** dan **Pengaturan → Data & akun**: tombol **"Ekspor ke Excel (CSV)"** yang membuka sheet berisi rentang bulan (default 3 bulan terakhir), pilihan dompet, jenis, kategori, dan format Excel (Indonesia/Inggris).
- **Cara mengunduh:** request memakai bearer token, jadi link biasa tidak bisa dipakai. Client melakukan `fetch` → `Blob` → `URL.createObjectURL` → `<a download>`. Di iOS PWA, di mana atribut `download` tidak andal, client memakai `navigator.share({ files: [file] })` kalau `navigator.canShare` mendukungnya, dan cadangannya membuka blob di tab baru.
- Indikator loading di tombol, karena PDF bisa butuh 1–2 detik.

---

## 8. Non-functional requirements

- **Performa:** PDF satu bulan dengan 500 transaksi selesai dalam **< 2 detik** di server produksi. CSV 24 bulan dengan 10.000 baris selesai dalam **< 3 detik** dengan memori puncak tambahan < 50 MB.
- **Determinisme:** input yang sama menghasilkan CSV yang byte-identik. Untuk PDF, metadata `CreationDate` diambil dari `ClockService` supaya bisa dipatok di test.
- **Tanpa jejak di disk:** tidak ada file sementara.
- **Ukuran image Docker:** bertambah < 5 MB (pdfkit + font).

---

## 9. Edge cases (WAJIB ditangani eksplisit)

| # | Kasus | Perilaku |
|---|---|---|
| X1 | Catatan berisi baris baru, `"`, `;`, atau emoji | Di-quote sesuai RFC 4180. Emoji aman karena UTF-8 + BOM. Di PDF, emoji yang tidak ada di font diganti `□`, dan itu tidak boleh membuat render gagal |
| X2 | Catatan diawali `=`, `+`, `-`, `@` | Diberi prefiks `'` (§4.1.2) |
| X3 | Transfer antar dua dompet yang sama-sama diekspor | Kedua sisinya ikut (`Transfer keluar` dan `Transfer masuk`). Jumlah `nominal_bertanda` dari semua dompet tetap benar karena keduanya saling menghapus |
| X4 | Dompet diarsipkan | Tetap bisa diekspor kalau `walletId` disebut eksplisit. Tidak ikut kalau `walletId` dikosongkan |
| X5 | Kategori diarsipkan | Nama kategori tetap ditampilkan |
| X6 | Bulan sedang berjalan | Boleh. PDF memberi label "Sementara: per {tanggal hari ini}" |
| X7 | Bulan tanpa transaksi dan tanpa budget | PDF tetap dibuat dengan teks "Tidak ada aktivitas di bulan ini" |
| X8 | Nama dompet berisi karakter yang tidak aman untuk nama file | Di-slug (`a-z0-9-`). Nama aslinya tetap tampil di dalam dokumen |
| X9 | Premium habis di tengah unduhan | Pengecekan dilakukan sekali di awal request. Unduhan yang sudah berjalan dibiarkan selesai |

---

## 10. Metrik keberhasilan

- ≥ 25% user Premium mengekspor minimal sekali per bulan.
- Pembukaan paywall ekspor (dari user gratis) menjadi salah satu dari 3 sumber konversi teratas.
- Nol laporan "angka PDF beda dengan layar" (dijaga oleh test konsistensi §11.2).

---

## 11. Acceptance criteria & test plan

### 11.1 Unit

- `csv-writer`: BOM, CRLF, quoting (koma, titik koma, kutip, baris baru), kedua delimiter, dan formula injection untuk setiap karakter pemicu.
- `transaction-rows`: setiap `kind` menghasilkan label §4.1.1, `arah` dan `nominal_bertanda` yang benar, dan kolom `dompet_lawan` terisi untuk transfer.
- **Golden file CSV:** fixture transaksi tetap → file `.csv` yang di-commit, lalu dibandingkan byte per byte.
- `month-document`: dibuat dari **golden fixture A, B, dan C** (PRD v1.1 §5). Model dokumennya memuat angka yang sama persis dengan `computeMonth`, termasuk label `OVER` di fixture B.
- `savings-document`: dibuat dari fixture D–F (PRD v2). Setoran fresh ≠ total setoran, dan penarikan muncul sebelum breakdown kategori.

### 11.2 E2E (supertest)

| # | Skenario |
|---|---|
| EX1 | User gratis memanggil kedua endpoint → 402 `PREMIUM_REQUIRED` |
| EX2 | User Premium → CSV 200, header dan BOM benar, jumlah baris sesuai, transaksi yang dihapus tidak ikut |
| EX3 | `walletId` milik user lain → 404 |
| EX4 | Rentang 25 bulan, `to < from`, atau format period salah → 422 |
| EX5 | PDF 200, diawali `%PDF-`, dan `Content-Disposition` benar |
| EX6 | **Konsistensi:** teks yang diekstrak dari PDF (devDependency `pdf-parse`) memuat `carryOut` dan total terpakai yang sama dengan `GET /reports/month/:period` |
| EX7 | Rate limit: ekspor ke-11 dalam satu menit → 429 |

### 11.3 Definition of Done

- Semua test di atas hijau, dan semua test yang sudah ada tetap hijau.
- CSV sudah dibuka manual di Excel (region Indonesia dan Inggris) dan Google Sheets, dan hasilnya terbaca benar. Screenshot dilampirkan di PR.
- PDF sudah dicek manual di HP (Android Chrome dan iOS Safari/PWA).
- README punya bagian **Ekspor**.

---

## 12. Rencana implementasi

| Milestone | Isi | Bisa di-merge sendiri? |
|---|---|---|
| **M0** | Fondasi Premium (#30) | Ya, issue terpisah |
| **M1: CSV backend** | `csv-writer`, `transaction-rows`, endpoint §6.1, streaming, golden file, EX2–EX4 | Ya |
| **M2: CSV client** | Sheet ekspor + pilihan format, unduh blob, share di iOS | Ya |
| **M3: PDF Date Budget** | `pdfkit` + font, `month-document`, renderer, endpoint §6.2, tombol di halaman Bulan, EX5–EX6 | Ya |
| **M4: PDF Tabungan** | `savings-document` + renderer | Ya |
| **M5: Paywall & rate limit** | `@RequiresPremium('export')`, paywall dengan contoh PDF, EX1, EX7 | Ya |
| **M6: Rilis** | README, uji manual §11.3 | — |

**Estimasi kasar:** M1–M2 sekitar 2–3 hari kerja, M3–M4 sekitar 3–4 hari kerja (paling lama di layout PDF).

---

## 13. Keputusan terbuka

| # | Pertanyaan | Usulan |
|---|---|---|
| D1 | #26 cukup JSON, dan CSV pindah ke sini? | Ya |
| D2 | Ada "rasa" gratis (misalnya PDF bulan lalu sekali per bulan)? | Tidak di v1 |
| D3 | Rentang maksimal CSV per request? | 24 bulan |
| D4 | Default delimiter? | Ikut bahasa browser (`id` → `;`) |
