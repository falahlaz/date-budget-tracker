# PRD — Fondasi Akun & Premium

**Versi dokumen:** 1.0
**Tanggal:** 2026-12-03
**Issue:**
- falahlaz/date-budget-tracker#30 (Fondasi Premium: plan, entitlement & kuota)
- falahlaz/date-budget-tracker#24 (Reset password lewat email)
- falahlaz/date-budget-tracker#26 (Hapus akun & ekspor data)
- falahlaz/date-budget-tracker#36 (Kunci scan struk dengan kuota bulanan)

**Owner:** Falah
**Status:** Diimplementasikan (M1–M7) di branch `claude/tender-feynman-rgrrdl`. Penyimpangan dari draf dicatat di bagian 7
**Bahasa dokumen:** Indonesia (prose) + English (identifier, schema, API, code)

---

## 0. Cara baca dokumen ini

Dokumen ini **menambah** PRD v1.1 (`PRDdatebudgettracker.md`) dan PRD v2. Tidak ada yang digantikan.

Isinya empat bagian yang dikerjakan berurutan:

| Bagian | Isi | Issue |
|---|---|---|
| **A** | Plan user & entitlement guard | #30 |
| **B** | Reset password lewat email | #24 |
| **C** | Hapus akun & ekspor data | #26 |
| **D** | Kuota scan struk (fitur pertama yang dikunci) | #36 |

Aturan umum:

- Bagian **DDL**, **API contract**, dan **Aturan** di setiap bagian bersifat **NORMATIF**.
- Engine perhitungan (`compute-month.ts`, engine tabungan) **TIDAK** disentuh sama sekali.
- Kata **HARUS / WAJIB** = MUST. **SEBAIKNYA** = SHOULD. **BOLEH** = MAY.
- Copy UI memakai "kamu" (`docs/revamp-assessment.md` P1 #6).
- Semua waktu "sekarang" diambil dari `ClockService`, tidak pernah dari `new Date()` di kode domain, supaya bisa dipatok di test.

---

## 1. Konteks & Masalah

Tanggal Tua akan dibuka untuk umum dan dimonetisasi dengan model **freemium**: mesin inti (jatah harian → sisa jadi budget weekend → carry-over) tetap gratis, sedangkan fitur tambahan berbayar.

Saat ini ada tiga hal yang membuat itu belum mungkin:

1. **App belum tahu siapa yang Premium.** Model `User` hanya punya email, password, dan nama. Tidak ada cara mengunci satu endpoint untuk sebagian user saja.
2. **User yang lupa password tidak punya jalan keluar** kecuali admin mengubah hash di database. Untuk app publik, apalagi yang ditagih bayaran, ini tidak bisa diterima.
3. **User tidak bisa mengambil datanya atau menghapus akunnya sendiri.** Ini soal etika dan relevan dengan UU Pelindungan Data Pribadi (UU PDP).

Sementara itu, **scan struk** adalah satu-satunya fitur yang biayanya naik lurus dengan jumlah user. Setiap scan menjalankan tesseract + sharp, kadang dua pass, dengan timeout 20 detik, dan saat ini tidak dibatasi sama sekali. Fitur ini jadi kandidat pertama untuk dikunci dengan kuota.

## 2. Goals & Non-Goals

**Goals**

1. Satu sumber kebenaran untuk status Premium, ditambah satu cara standar untuk mengunci endpoint: guard untuk fitur on/off dan kuota untuk fitur terukur.
2. Premium bisa diaktifkan **manual lewat CLI** untuk early adopter dan tester, sebelum payment gateway ada.
3. User bisa mereset password sendiri lewat email tanpa membuka celah enumerasi akun.
4. User bisa mengunduh **semua** datanya (JSON) dan menghapus akunnya sendiri, secara permanen dan tuntas.
5. Scan struk dibatasi **10 per bulan** untuk user gratis, tanpa batas untuk Premium, dan scan yang gagal tidak memotong kuota.

**Non-Goals (fase ini)**

- Payment gateway (Midtrans/Xendit), webhook, perpanjangan otomatis, dan halaman checkout. Akan dibuat issue terpisah setelah fondasi ini selesai.
- Verifikasi email dan CAPTCHA (#25). Layanan email dari Bagian B dipakai ulang di sana nanti.
- Ekspor CSV/PDF siap pakai (#32, Premium). Bagian C hanya menyediakan JSON mentah.
- Edit profil (#28) dan timezone per user (#27).
- Fitur Premium lain (#31–#35). Fondasi ini hanya menyediakan mekanisme kuncinya.

---

## Bagian A — Plan user & entitlement (#30)

### A.1 Aturan (NORMATIF)

1. Status Premium **diturunkan** dari satu kolom: `users.premium_until`.
   - `premium_until > now` → `PREMIUM`.
   - `NULL` atau sudah lewat → `FREE`.

   Tidak ada kolom `plan` terpisah, karena dua kolom yang harus selalu sinkron pasti suatu saat tidak sinkron. Premium yang habis otomatis jatuh ke FREE tanpa cron.
2. **Lifetime** (misalnya untuk early adopter) disimpan sebagai `premium_until = '2099-12-31 23:59:59'`. Tidak ada kasus khusus di kode.
3. Setiap perubahan `premium_until` **HARUS** juga menulis satu baris ke `premium_grants`, di dalam DB transaction yang sama. Tabel ini adalah riwayat audit ("siapa memberi Premium, kapan, sampai kapan, kenapa") dan nantinya juga tempat payment gateway mencatat pembayaran.
4. Memberi Premium ke user yang masih aktif **memperpanjang dari `premium_until` yang ada**, bukan dari hari ini. Rumusnya `max(now, premium_until) + durasi`, jadi user tidak rugi kalau memperpanjang lebih awal.
5. Penolakan karena Premium dijawab **HTTP 402** dengan kode error baru `PREMIUM_REQUIRED`. Detailnya menyebut fitur dan alasan, supaya client bisa menampilkan paywall yang tepat:

   ```json
   {
     "statusCode": 402,
     "error": "PREMIUM_REQUIRED",
     "message": "receipt_scan quota for 2026-12 is used up",
     "details": [
       { "field": "feature", "constraint": "receipt_scan" },
       { "field": "reason",  "constraint": "QUOTA_EXCEEDED" }
     ],
     "timestamp": "…",
     "path": "/api/transactions/scan"
   }
   ```

   `reason` adalah salah satu dari `NOT_PREMIUM` atau `QUOTA_EXCEEDED`. Bentuk `ErrorResponseBody` yang ada tidak berubah. Yang bertambah hanya satu entri di `ERROR_CODES` (`PREMIUM_REQUIRED: 402`) dan satu factory `AppException.premiumRequired(feature, reason, message)`.

### A.2 Katalog fitur

Semua fitur yang bisa dikunci didaftarkan di **satu file**, `src/modules/entitlements/features.ts`, supaya batas gratis dan Premium terbaca di satu tempat:

```ts
export const FEATURES = {
  /** Scan struk: terukur per bulan kalender (Bagian D). */
  receipt_scan: { kind: 'quota', freeMonthlyLimit: 10, premiumMonthlyLimit: null },
  // Fitur on/off nanti, contoh:
  // export_reports: { kind: 'premium_only' },
  // shared_wallet:  { kind: 'premium_only' },
} as const satisfies Record<string, FeatureDefinition>;

export type FeatureKey = keyof typeof FEATURES;
```

`null` berarti tanpa batas. Mengubah batas cukup dengan mengedit file ini, tanpa migrasi.

### A.3 Komponen server

```
src/modules/entitlements/
  entitlements.module.ts        @Global, supaya modul fitur tinggal inject
  features.ts                   katalog A.2
  entitlements.service.ts       isPremium(user), planOf(user), assertPremium(user, feature)
  usage.service.ts              reserve / release kuota (Bagian D)
  requires-premium.decorator.ts @RequiresPremium('feature') — metadata
  premium.guard.ts              APP_GUARD kedua, dijalankan setelah JwtAuthGuard; diam kalau tidak ada metadata
src/modules/account/
  account.controller.ts         GET /api/account, /usage, /export; DELETE /api/account (Bagian C)
  account.service.ts
```

- `JwtStrategy.validate` sudah membaca ulang user dari DB di setiap request. `AuthenticatedUser` cukup ditambah `premiumUntil: Date | null`, sehingga guard **tidak** butuh query tambahan.
- `EntitlementsService.isPremium(user)` membandingkan dengan `ClockService.now()`, jadi bisa dipatok di test.

### A.4 DDL (NORMATIF)

```sql
ALTER TABLE users
  ADD COLUMN premium_until DATETIME NULL AFTER display_name;

-- Riwayat setiap perubahan premium_until. Tidak pernah di-UPDATE atau di-DELETE, kecuali ikut hapus akun.
CREATE TABLE premium_grants (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id              INT UNSIGNED NOT NULL,
  source               ENUM('MANUAL','PAYMENT') NOT NULL,
  previous_until       DATETIME NULL,
  new_until            DATETIME NULL,       -- NULL = Premium dicabut
  note                 VARCHAR(255) NULL,   -- "early adopter", "tester", id pembayaran nanti
  created_at           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_grant_user (user_id, created_at),
  CONSTRAINT fk_grant_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Collation mengikuti migrasi yang sudah ada (`utf8mb4_unicode_ci`), bukan `utf8mb4_0900_ai_ci`.

`down.sql` mengikuti prinsip "down.sql refuses rather than destroys" di README dan **HARUS** menolak jalan dalam dua kondisi:

1. **Masih ada user Premium aktif** (`premium_until > UTC_TIMESTAMP()`). Rollback tidak boleh diam-diam mencabut Premium orang yang sudah membayar.
2. **`premium_grants` berisi baris.** Itu satu-satunya jejak audit siapa diberi Premium, dan dibutuhkan kalau ada sengketa pembayaran.

`password_reset_tokens` dan `usage_counters` boleh di-drop tanpa penjaga. Isinya link yang kedaluwarsa dalam satu jam dan hitungan kuota bulan berjalan, jadi kehilangannya paling-paling membuat user minta email reset lagi atau mendapat beberapa scan ekstra.

Migrasi ini tidak mengubah bentuk respons API, jadi snapshot gate dijalankan dengan `SNAPSHOT_STRICT=1`. Penyesuaian bawaan `snapshot:diff` khusus untuk migrasi v1.1→v2, dan kalau dipakai di sini akan melaporkan beda palsu.

### A.5 API contract (NORMATIF)

```
GET /api/auth/me
  → 200 { id, email, displayName, plan: 'FREE'|'PREMIUM', premiumUntil: ISO8601|null }
        (plan dan premiumUntil adalah field aditif)

GET /api/auth/config                  publik
  → 200 { registrationEnabled, premiumContactUrl: string|null }
        (premiumContactUrl aditif, dari env PREMIUM_CONTACT_URL)

GET /api/account/usage
  → 200 { period: 'YYYY-MM', resetsOn: 'YYYY-MM-DD',
          features: { receipt_scan: { used: 3, limit: 10 | null } } }
```

### A.6 CLI

```bash
npm run cli -- user:premium --email=a@b.com --days=30 --note="tester"
npm run cli -- user:premium --email=a@b.com --until=2027-06-30
npm run cli -- user:premium --email=a@b.com --lifetime --note="early adopter"
npm run cli -- user:premium --email=a@b.com --revoke
npm run cli -- user:premium --email=a@b.com            # hanya menampilkan status + riwayat
```

- Opsi `--days`, `--until`, `--lifetime`, dan `--revoke` saling eksklusif.
- Setiap perintah menulis `premium_grants` dengan `source = 'MANUAL'`.
- `--until` ditafsirkan sebagai akhir hari itu di `APP_TZ` (23:59:59 WIB).

### A.7 Client

- **`auth-context.tsx`**: `user.plan` dan `user.premiumUntil` tersedia di seluruh app lewat `useAuth()`.
- **`api.ts`**: `ApiError` ditambah `isPremiumRequired` (status 402) serta `premiumFeature` dan `premiumReason` yang dibaca dari `details`.
- **`PaywallSheet`** (komponen bersama): dipanggil dengan `feature`, lalu menampilkan judul dan manfaat sesuai fitur. Tombol utamanya:
  - Kalau `premiumContactUrl` ada: **"Hubungi kami untuk Premium"**, yang membuka link itu (misalnya WhatsApp).
  - Kalau tidak ada: **"Premium segera hadir"** (nonaktif).
- **Halaman `/premium`**: daftar manfaat Premium, status plan user, dan tanggal berakhirnya. Bisa dibuka dari Pengaturan.
- **Pengaturan → Akun**: badge **Gratis** / **Premium s.d. 31 Des 2026**.

---

## Bagian B — Reset password lewat email (#24)

### B.1 Layanan email

**Pilihan: Resend.** Alasannya: API HTTP sederhana tanpa SDK (cukup `fetch`), free tier 3.000 email per bulan (jauh di atas kebutuhan awal), dan setup domain (SPF/DKIM) yang mudah lewat Cloudflare DNS yang sudah dipakai.

Abstraksinya meniru `StorageService` yang sudah ada:

```
src/modules/mail/
  mail.service.ts           interface MailService { send(message): Promise<void> } + token DI
  resend-mail.service.ts    driver produksi
  log-mail.service.ts       driver dev/test: mencetak email (termasuk link) ke log, tidak mengirim apa pun
  templates/
    password-reset.ts       fungsi murni → { subject, text, html }, bahasa Indonesia
```

Konfigurasi env (ditambahkan ke `env.schema.ts`):

| Variabel | Wajib | Keterangan |
|---|---|---|
| `MAIL_DRIVER` | – | `resend`, `log`, atau `disabled`. Kosong → `log` di luar production, `disabled` di production (lihat bagian 7) |
| `RESEND_API_KEY` | kalau `resend` | Validasi zod menolak boot kalau driver `resend` tapi key kosong |
| `MAIL_FROM` | kalau `resend` | Contoh: `Tanggal Tua <noreply@domain>` |
| `APP_PUBLIC_URL` | ya, di production | Basis link di email, misalnya `https://tanggaltua.example`. Link **tidak boleh** dibangun dari header `Host`, karena header itu bisa dipalsukan (host header poisoning) |

Langkah manual untuk owner: verifikasi domain pengirim di Resend (menambah record DNS di Cloudflare) dan menyimpan API key di `.env` server.

### B.2 Aturan (NORMATIF)

1. **Token**: 32 byte acak (`randomBytes(32).toString('hex')`). Yang disimpan hanya **hash SHA-256**-nya, memakai fungsi `hashToken` yang sudah ada di `auth.service.ts`. Token mentah hanya muncul di email.
2. Token berlaku **60 menit** dan **sekali pakai** (`used_at`).
3. Membuat token baru **membatalkan** semua token reset sebelumnya milik user itu yang belum terpakai. Hanya link terakhir yang berlaku.
4. **Anti-enumerasi:** `forgot-password` **selalu** menjawab 200 dengan pesan yang sama, baik email terdaftar maupun tidak. Pengiriman email dilakukan **tanpa ditunggu** (fire-and-forget dengan log error), supaya waktu respons tidak membocorkan apakah email ada.
5. **Anti-spam email:** maksimal **3 email reset per user per jam**. Kalau lewat batas, server diam-diam tidak mengirim, tapi tetap menjawab 200 (aturan 4). Ini ditambah throttle per IP yang sama dengan login (5 per 15 menit).
6. **Reset berhasil:**
   - Password diganti.
   - Token ditandai terpakai.
   - **Semua refresh token dicabut**, sama seperti `changePassword`, supaya semua device lain logout.
   - Ketiganya dilakukan dalam satu DB transaction.
   - User **tidak** otomatis login. Client diarahkan ke `/login` dengan pesan sukses.
7. Aturan password baru sama dengan `ChangePasswordDto.newPassword` (8–200 karakter). Validasinya memakai satu definisi bersama.
8. Halaman reset memakai `Referrer-Policy: no-referrer` (default helmet). Client membaca token dari URL lalu langsung menghapusnya dari address bar (`history.replaceState`), supaya token tidak tertinggal di riwayat browser.

### B.3 DDL (NORMATIF)

```sql
CREATE TABLE password_reset_tokens (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reset_token_hash (token_hash),
  KEY idx_reset_user (user_id, created_at),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### B.4 API contract (NORMATIF)

```
POST /api/auth/forgot-password     publik, throttle login
  { email }
  → 200 { message: "Kalau email itu terdaftar, link reset sudah kami kirim." }
  → 422 hanya untuk email yang formatnya tidak valid

POST /api/auth/reset-password      publik, throttle login
  { token, newPassword }
  → 204
  → 422 { details: [{ field: 'token', constraint: 'invalid' }] }
        token tidak ada, kedaluwarsa, sudah dipakai, atau dibatalkan. Satu jawaban yang sama
        untuk semua kasus, supaya status token tidak bocor
  → 422 password tidak memenuhi aturan
```

### B.5 Email

- **Subjek:** "Reset password Tanggal Tua"
- **Isi (teks dan HTML sederhana):**
  - Sapaan dengan nama tampilan.
  - Tombol/link `{APP_PUBLIC_URL}/reset-password?token=…`.
  - "Link ini berlaku 60 menit dan hanya bisa dipakai sekali."
  - "Kalau kamu tidak meminta reset, abaikan email ini. Password kamu tidak berubah."
- Tanpa gambar eksternal dan tanpa tracking pixel.

### B.6 Client

- **Halaman login:** link **"Lupa password?"** di bawah field password.
- **`/forgot-password`:** satu field email. Setelah dikirim, form diganti pesan netral dari server, ditambah "Cek folder spam juga ya." Tombol kirim ulang dinonaktifkan 60 detik.
- **`/reset-password`:** field password baru + konfirmasi. Kalau token tidak valid, tampilkan "Link ini sudah tidak berlaku" dengan tombol "Minta link baru".
- Kedua halaman bisa dibuka **tanpa login** dan memakai layout yang sama dengan login/daftar.

---

## Bagian C — Hapus akun & ekspor data (#26)

### C.1 Aturan (NORMATIF)

1. **Ekspor data selalu gratis.** Membawa data sendiri adalah hak user, bukan fitur Premium.
2. Ekspor berisi **semua** baris milik user di setiap tabel, termasuk transaksi yang di-soft-delete (ditandai `deletedAt`, karena itu tetap data user), riwayat `premium_grants`, dan metadata struk (tanpa file gambarnya).
3. Ekspor **TIDAK** berisi: `password_hash`, `refresh_tokens`, `password_reset_tokens`, dan `usage_counters`. Isinya data teknis keamanan, bukan data pribadi user.
4. **Hapus akun** butuh **password saat ini** dan pengetikan ulang kata `HAPUS`. Ini dua penghalang terhadap salah tekan dan terhadap sesi yang tertinggal di device orang lain.
5. Penghapusan bersifat **permanen dan langsung** (hard delete), tanpa masa tunggu. Alasannya: app ini tidak punya mekanisme pemulihan akun, dan menyimpan data orang yang sudah minta dihapus justru menjadi risiko.
6. Semua baris dihapus dalam **satu DB transaction**, dengan urutan eksplisit yang sama dengan `resetDatabase` di `test/app-harness.ts`, tapi difilter `where: { userId }`. Urutan eksplisit **WAJIB**, karena `repayment_allocations → transactions` memakai `ON DELETE RESTRICT`, sehingga cascade dari `users` saja bisa gagal tergantung urutan InnoDB.
7. **File struk** di `storage/` dihapus **setelah** transaksi DB commit:
   - Kumpulkan semua `storageKey` dan `thumbKey` sebelum menghapus baris.
   - Kegagalan menghapus satu file dicatat di log sebagai warning dan **tidak** membatalkan penghapusan akun.
   - File yatim seperti itu diberi tugas pembersihan terpisah.
8. Setelah berhasil, cookie refresh dihapus. Access token yang masih hidup otomatis tidak bisa dipakai, karena `JwtStrategy` membaca ulang user di setiap request dan menolak user yang tidak ada (perilaku ini sudah ada).
9. Premium yang masih aktif **ikut hangus** tanpa refund otomatis. Dialog konfirmasi **HARUS** menyebut ini kalau user sedang Premium.
10. **Backup** (`npm run backup`) masih bisa berisi data user sampai backup itu dirotasi. Kebijakan Privasi (#29) **HARUS** menyebut masa simpan backup.

### C.2 API contract (NORMATIF)

```
GET /api/account/export
  → 200 Content-Type: application/json
        Content-Disposition: attachment; filename="tanggal-tua_ekspor_{YYYY-MM-DD}.json"
        Cache-Control: no-store
  Rate limit: 5 per jam per user.

DELETE /api/account
  { password, confirmation: "HAPUS" }
  → 204 (cookie refresh dihapus)
  → 401 password salah
  → 422 confirmation bukan "HAPUS"
  Throttle login (5 per 15 menit per IP), karena endpoint ini menerima password.
```

**Bentuk berkas ekspor:**

```json
{
  "format": "tanggal-tua-export",
  "version": 1,
  "exportedAt": "2026-12-03T13:00:00.000Z",
  "timeZone": "Asia/Jakarta",
  "user": { "email": "…", "displayName": "…", "createdAt": "…", "premiumUntil": null },
  "wallets": [], "categories": [], "monthlyBudgets": [], "transactions": [],
  "savingsGoals": [], "repaymentAllocations": [], "bills": [], "billPayments": [],
  "loans": [], "loanRepayments": [], "receipts": [], "premiumGrants": []
}
```

- Nama field memakai camelCase yang sama dengan respons API.
- Uang tetap integer rupiah, dan tanggal-saja tetap `YYYY-MM-DD`.
- `version` ada supaya format bisa berubah nanti tanpa membuat bingung.
- Kalau ada tabel baru di masa depan, tabel itu **HARUS** ditambahkan ke ekspor dan ke urutan penghapusan. Test C.4 #4 menjaga ini.

### C.3 Client

**Pengaturan → bagian baru "Data & akun":**

- **"Unduh semua data (JSON)"**: memakai `fetch` lalu Blob lalu unduh, karena request butuh bearer token.
- **"Hapus akun"** (teks merah): membuka sheet yang menjelaskan apa yang akan hilang:
  - semua dompet, transaksi, budget, tabungan, tagihan, dan piutang
  - sisa Premium, kalau ada

  Sheet itu menyarankan unduh data dulu (ada tombolnya), lalu meminta password dan ketik `HAPUS`. Tombol final baru aktif setelah keduanya terisi.
- Setelah berhasil: semua cache TanStack Query dibersihkan, `localStorage` milik app dihapus, lalu diarahkan ke `/login` dengan pesan "Akun kamu sudah dihapus."

### C.4 Test yang khusus untuk bagian ini

1. User A dan B masing-masing punya data di **setiap** tabel. Setelah A dihapus, semua baris A hilang dan semua baris B utuh (dihitung per tabel).
2. A punya withdrawal yang sebagian sudah dilunasi (allocation dengan `RESTRICT`). Penghapusan tetap berhasil.
3. File struk A hilang dari storage, dan file B tetap ada.
4. **Test penjaga skema:** daftar model Prisma (`Prisma.dmmf`) dibandingkan dengan daftar tabel yang ditangani ekspor dan penghapusan. Kalau ada model baru yang punya `userId` tapi tidak ada di kedua daftar, test gagal.
5. Ekspor tidak memuat `passwordHash` atau token apa pun. Cek dengan pencarian string di JSON-nya.
6. Access token lama setelah hapus akun → 401.

---

## Bagian D — Kuota scan struk (#36)

### D.1 Aturan (NORMATIF)

1. **Batas:** user gratis **10 scan berhasil per bulan**. Premium tanpa batas (`FEATURES.receipt_scan`).
2. **Periode:** bulan kalender di `APP_TZ`, dari `ClockService.currentPeriod()`. Kuota reset otomatis tanggal 1 pukul 00:00 WIB karena period-nya berganti. Tidak ada cron.
3. **Pesan dulu, kembalikan kalau gagal:**
   - Sebelum OCR jalan, kuota **dipesan** secara atomik.
   - Kalau scan berakhir dengan error apa pun (gambar tidak ada, format salah, tidak terbaca, timeout, transaksi gagal, atau error tak terduga), pesanan itu **dikembalikan**.
   - User hanya "membayar" scan yang menghasilkan saran isian.
4. **Atomik di bawah konkurensi.** Dua scan paralel saat sisa kuota 1 **HARUS** hanya meloloskan satu. Polanya:

   ```sql
   INSERT INTO usage_counters (user_id, feature, period, used) VALUES (?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE used = used + 1;
   SELECT used FROM usage_counters WHERE user_id = ? AND feature = ? AND period = ?;
   -- kalau used > limit: UPDATE … SET used = used - 1, lalu tolak dengan 402
   ```

   Untuk Premium, langkah yang sama tetap dijalankan, tapi tanpa pengecekan batas. Hitungannya tetap tercatat untuk metrik pemakaian.
5. **Penolakan:** 402 `PREMIUM_REQUIRED` dengan `feature = receipt_scan` dan `reason = QUOTA_EXCEEDED`. Pengecekan kuota dilakukan **sebelum** file diproses (validasi multer untuk ukuran file tetap jalan lebih dulu, seperti sekarang).
6. **Rate limit** untuk semua user, termasuk Premium: **10 scan per menit per user**. Ini melindungi CPU server dari skrip, terpisah dari kuota bulanan.
7. **Turun dari Premium ke gratis di tengah bulan:** scan yang sudah terpakai bulan itu tetap dihitung. Kalau sudah ≥ 10, scan berikutnya langsung ditolak sampai bulan depan.
8. **Input manual tidak pernah dikunci.** Kuota hanya berlaku untuk scan.

### D.2 DDL (NORMATIF)

```sql
-- Penghitung pemakaian generik per fitur per bulan. Dipakai ulang oleh fitur berkuota lain nanti.
CREATE TABLE usage_counters (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  feature     VARCHAR(40) NOT NULL,
  period      CHAR(7) NOT NULL,          -- 'YYYY-MM'
  used        INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usage (user_id, feature, period),
  CONSTRAINT fk_usage_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Tabel ini dibuat di **milestone M1**, bersama tabel fondasi lain, supaya hanya ada satu migrasi fondasi.

### D.3 API contract (NORMATIF)

```
POST /api/transactions/scan          (endpoint yang sudah ada)
  → 200 { …ScanResult yang ada…, quota: { used: 4, limit: 10 | null, resetsOn: '2027-01-01' } }
        (quota adalah field aditif)
  → 402 PREMIUM_REQUIRED (receipt_scan / QUOTA_EXCEEDED)
  → 429 lebih dari 10 scan per menit
  → 413 / 415 / 422 sama seperti sekarang, dan kuota dikembalikan
```

### D.4 Komponen server

- `UsageService.reserve(user, 'receipt_scan')` mengembalikan `{ used, limit }` atau melempar 402. `UsageService.release(user, 'receipt_scan')` mengembalikan pesanan.
- Logika pesan dan kembalikan ditaruh di **`ScanController`**, bukan di `ScanService`, supaya `ScanService` dan semua test parser-nya tetap tidak tahu apa-apa soal kuota:

  ```ts
  const reservation = await this.usage.reserve(user, 'receipt_scan');
  try {
    const result = await this.scanner.scan(dto.provider, file?.buffer);
    return { ...result, quota: reservation.snapshot() };
  } catch (error) {
    await this.usage.release(user, 'receipt_scan');
    throw error;
  }
  ```

### D.5 Client

- **Panel scan** (`receipt-scan-panel.tsx`):
  - Teks kecil **"Sisa scan bulan ini: 6 dari 10"**, diambil dari `GET /api/account/usage` dan diperbarui dari field `quota` setiap kali scan berhasil.
  - Untuk Premium, teks ini tidak ditampilkan.
- **Kuota habis:**
  - Tombol "Pilih gambar" diganti **"Kuota scan bulan ini habis"**, yang membuka `PaywallSheet` dengan judul "Scan struk tanpa batas".
  - Tetap ada teks: "Kamu masih bisa mencatat manual. Kuota balik lagi tanggal 1."
- **402 dari server** (misalnya kuota habis di device lain) membuka paywall yang sama, bukan toast error biasa. `scanErrorMessage` perlu menangani 402.

---

## 3. Env baru (ringkasan)

| Variabel | Default | Bagian |
|---|---|---|
| `PREMIUM_CONTACT_URL` | kosong | A |
| `MAIL_DRIVER` | `log` (dev) / `disabled` (production) | B |
| `RESEND_API_KEY` | – | B |
| `MAIL_FROM` | – | B |
| `APP_PUBLIC_URL` | `http://localhost:3000` (wajib diisi di production) | B |

Semuanya ditambahkan ke `env.schema.ts`, `.env.example`, `docker-compose.yml`, dan README. Validasi zod **HARUS** menolak boot kalau `NODE_ENV=production` dan `MAIL_DRIVER=log`. Tanpa aturan ini, reset password di production diam-diam tidak pernah mengirim email.

---

## 4. Test plan

### 4.1 Unit (tanpa DB)

- `EntitlementsService`:
  - `premium_until` `NULL`, di masa lalu, tepat sama dengan `now`, dan di masa depan (dengan jam yang dipatok).
  - Perpanjangan memakai `max(now, until) + durasi`.
- `PremiumGuard`:
  - Tanpa metadata → lolos.
  - User gratis → 402 dengan `details` yang benar.
  - User Premium → lolos.
- Template email: link memakai `APP_PUBLIC_URL`, dan tidak pernah memakai header `Host`.
- `env.schema`:
  - `MAIL_DRIVER=resend` tanpa key → gagal boot.
  - Production + `log` → gagal boot.
- `errorCodeForStatus(402)` → `PREMIUM_REQUIRED`.

### 4.2 E2E (supertest, MySQL)

| # | Skenario |
|---|---|
| F1 | `GET /auth/me` user baru → `plan: FREE`. Setelah CLI `--days=30` → `PREMIUM` dengan tanggal yang benar, dan satu baris `premium_grants` |
| F2 | Premium kedaluwarsa (jam dipatok melewati `premium_until`) → `FREE` tanpa proses apa pun |
| R1 | `forgot-password` email terdaftar dan tidak terdaftar → respons identik, dan hanya yang terdaftar memanggil `MailService` (fake yang merekam) |
| R2 | Token valid → 204. Login dengan password baru berhasil, password lama 401, refresh token lama 401 |
| R3 | Token yang sama dipakai kedua kali, token kedaluwarsa (jam dipatok +61 menit), dan token lama setelah token baru dibuat → semua 422 `token/invalid` |
| R4 | Email reset ke-4 dalam satu jam → respons tetap 200, tapi `MailService` tidak dipanggil |
| D1 | `GET /account/export` → memuat data dari setiap tabel (lihat C.4 #1), tanpa `passwordHash` |
| D2 | `DELETE /account` password salah → 401. Confirmation salah → 422. Data tetap utuh |
| D3 | Hapus akun berhasil → C.4 #1, #2, #3, #6 |
| Q1 | User gratis: scan ke-1 sampai ke-10 berhasil (OCR di-stub) dengan `quota.used` naik. Scan ke-11 → 402 `QUOTA_EXCEEDED` |
| Q2 | Scan yang gagal (stub melempar `unreadable`) → `used` tidak berubah |
| Q3 | Jam dipatok ke bulan berikutnya → kuota kembali 0 dari 10 |
| Q4 | Premium: scan ke-11 dan seterusnya berhasil, dan `limit` bernilai `null` |
| Q5 | Dua scan paralel saat `used = 9` → tepat satu yang 200, satu lagi 402, dan akhirnya `used = 10` |
| Q6 | Scan ke-11 dalam satu menit → 429 |

### 4.3 Client (Vitest)

- `ApiError.isPremiumRequired` dan pembacaan `details`.
- Teks sisa kuota dan status habis di panel scan.
- Halaman reset: token dihapus dari URL setelah dibaca.

### 4.4 Definition of Done

- Semua test baru hijau. Semua test lama (237 unit, 133 e2e, 50 client) tetap hijau **tanpa diubah**, kecuali harness e2e (`resetDatabase` ditambah tabel baru).
- `migration.sql` + `down.sql` sudah dijalankan maju dan mundur di database berisi data, dan `snapshot:diff` lolos (fondasi tidak boleh mengubah angka laporan apa pun).
- README mendapat bagian **Premium & kuota**, **Reset password**, **Data & akun**, dan env baru.
- Reset password sudah dicoba ujung-ke-ujung di server sungguhan dengan Resend (email benar-benar masuk, termasuk cek folder spam Gmail).

---

## 5. Rencana implementasi

Setiap milestone adalah **satu PR** yang bisa di-merge sendiri. Urutannya dibuat supaya app tetap bisa dirilis di antara milestone mana pun.

| # | Milestone | Isi | Bergantung pada |
|---|---|---|---|
| **M1** | Skema fondasi | Satu migrasi: `users.premium_until`, `premium_grants`, `password_reset_tokens`, `usage_counters` + `down.sql`. Harness `resetDatabase` diperbarui. Perilaku app belum berubah | – |
| **M2** | Entitlement (A) | Modul `entitlements`, kode error 402, `PremiumGuard`, katalog fitur, `plan` di `/auth/me`, `/account/usage`, CLI `user:premium`. Test F1–F2 | M1 |
| **M3** | Kuota scan (D) | `UsageService`, scan controller pesan/kembalikan, field `quota`, rate limit 10 per menit. Test Q1–Q6 | M2 |
| **M4** | Client Premium & kuota | `ApiError.isPremiumRequired`, `PaywallSheet`, halaman `/premium`, badge plan di Pengaturan, sisa kuota dan paywall di panel scan | M2, M3 |
| **M5** | Layanan email + reset password (B) | Modul `mail` (driver `log` dan `resend`), env baru, endpoint B.4, halaman `/forgot-password` dan `/reset-password`. Test R1–R4 | M1 |
| **M6** | Hapus akun & ekspor (C) | Modul `account` (ekspor + hapus), bagian "Data & akun" di Pengaturan. Test D1–D3 dan penjaga skema C.4 #4 | M1 |
| **M7** | Rilis | README, `.env.example`, setup domain Resend di produksi, aktifkan Premium manual untuk akun sendiri dan tester | Semua |

**Catatan urutan:**

- **M5 dan M6** tidak bergantung pada entitlement, jadi bisa dikerjakan paralel dengan M2–M4 kalau mau.
- **Urutan yang gue sarankan:** M1 → M2 → M3 → M4 (Premium dan kuota bisa langsung dirasakan) → M5 → M6. Alternatifnya, M5 dan M6 didahulukan kalau target utamanya membuka app untuk umum, karena keduanya masuk P0 di `docs/revamp-assessment.md`.

**Risiko utama:**

| Risiko | Mitigasi |
|---|---|
| Email reset masuk spam atau tidak terkirim | Verifikasi SPF/DKIM di Resend sebelum M5 dirilis. Driver `log` ditolak di production |
| Hapus akun meninggalkan data karena ada tabel baru yang terlupa | Test penjaga skema C.4 #4 |
| Kuota bocor karena race condition | Pola increment-lalu-cek atomik (D.1 #4) ditambah test Q5 |
| Premium manual lupa dicabut | `premium_until` selalu punya tanggal (kecuali lifetime), dan `premium_grants` jadi jejak audit |

---

## 6. Keputusan terbuka

| # | Pertanyaan | Usulan |
|---|---|---|
| K1 | Batas scan gratis per bulan | 10 |
| K2 | Scan yang gagal memotong kuota? | Tidak (dikembalikan) |
| K3 | Layanan email | Resend |
| K4 | Masa berlaku link reset | 60 menit |
| K5 | Hapus akun langsung permanen, atau ada masa tunggu (misalnya 7 hari bisa dibatalkan)? | Langsung permanen |
| K6 | Ekspor #26 cukup JSON (CSV dan PDF jadi Premium di #32)? | Ya |
| K7 | Tujuan tombol "Hubungi kami untuk Premium" sebelum ada payment gateway | Link WhatsApp lewat `PREMIUM_CONTACT_URL` |

---

## 7. Catatan implementasi (penyimpangan dari draf)

1. **`MAIL_DRIVER` kosong di production = `disabled`, bukan gagal boot.** Push ke `main` langsung deploy, dan `docker-compose.yml` memasang `NODE_ENV=production`. Kalau aturan "production wajib email" dipakai mentah-mentah, server live mati saat upgrade sebelum Resend disiapkan. Jadi:
   - `MAIL_DRIVER=log` di production tetap **ditolak** boot (aturan B.1 terjaga: tidak ada reset yang pura-pura terkirim).
   - Kosong → driver `disabled`: "Lupa password?" disembunyikan (`/auth/config` → `passwordResetEnabled: false`) dan kedua endpoint menjawab 403.
   - Begitu `MAIL_DRIVER=resend` + key + `MAIL_FROM` + `APP_PUBLIC_URL` diisi, reset aktif tanpa perubahan kode.
2. **Kode error baru `INVALID_PASSWORD` (401)** untuk password yang diketik ulang salah (hapus akun, ganti password). Client menganggap setiap `401 UNAUTHORIZED` sebagai sesi habis, lalu refresh dan logout; untuk salah ketik itu jawaban yang salah. Status HTTP tetap 401 sesuai C.2; hanya kodenya yang beda. Bug yang sama di ganti password ikut beres.
3. **Batas 3 email reset per jam dihitung di bawah row lock** (`SELECT … FOR UPDATE` pada baris user). Tanpa itu, request paralel bisa sama-sama lolos hitungan dan mengirim lebih dari 3 email.
4. **Ekspor tidak menyertakan `storageKey`/`thumbKey` struk.** Itu path di server, bukan data user; filenya memang tidak ikut ekspor (C.1 #2).
5. **Daftar tabel user ada di satu tempat:** `src/modules/account/user-data.ts` (`USER_TABLES`), dipakai ekspor dan penghapusan sekaligus; test penjaga skema (C.4 #4) membandingkannya dengan `Prisma.dmmf`.
