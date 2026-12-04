# PRD — Dompet Bersama (Pasangan)

**Versi dokumen:** 1.0
**Tanggal:** 2026-12-03
**Issue:** falahlaz/date-budget-tracker#31
**Bergantung pada:** falahlaz/date-budget-tracker#30 (Fondasi Premium: plan, entitlement & kuota)
**Owner:** Falah
**Status:** Draft, menunggu review
**Bahasa dokumen:** Indonesia (prose) + English (identifier, schema, API, code)

---

## 0. Cara baca dokumen ini

Dokumen ini **menambah** PRD v1.1 (`PRDdatebudgettracker.md`) dan PRD v2. Dokumen ini tidak menggantikan keduanya.

- **§4 (Aturan akses)**, **§6 (Data model)**, dan **§7 (API contract)** bersifat **NORMATIF**.
- Engine perhitungan (`compute-month.ts`) **TIDAK BOLEH** berubah. Dompet bersama hanyalah soal *siapa yang boleh membaca dan menulis* baris di sebuah dompet. Cara angka dihitung tetap sama.
- Kata **HARUS / WAJIB** = MUST. **SEBAIKNYA** = SHOULD. **BOLEH** = MAY.
- Copy UI memakai "kamu", mengikuti rekomendasi di `docs/revamp-assessment.md` (P1 #6).

---

## 1. Konteks & Masalah

Tanggal Tua lahir dari satu masalah: budget kencan yang habis lebih cepat dari harapan. Tapi kencan dilakukan **berdua**, sedangkan app saat ini hanya bisa dipakai satu orang. Akibatnya:

- Kalau pasangan yang bayar, pengeluaran itu tidak tercatat, atau baru dicatat belakangan oleh satu orang dari ingatan.
- Pasangan tidak bisa melihat "sisa jatah weekend kita" sebelum memilih tempat makan, padahal itu inti app ini.
- Pasangan yang patungan (masing-masing setor ke satu pot) tidak punya tempat untuk mencatatnya.

Ini tercatat sebagai P2 #1 di `docs/revamp-assessment.md` dan dipilih sebagai **fitur andalan Premium**, karena nilainya langsung terasa dan sulit ditiru app budgeting umum.

## 2. Goals

1. Dua orang bisa mencatat ke **satu dompet Date Budget** yang sama, dan keduanya melihat angka yang identik (jatah hari ini, sisa weekend, carry-over).
2. Setiap transaksi menunjukkan **siapa yang mencatat**.
3. Mengundang pasangan **tidak butuh email**. Cukup satu link yang dikirim lewat WhatsApp.
4. Pasangan yang diundang **tidak perlu Premium**. Yang bayar cukup satu orang.
5. Engine, invariant, dan golden fixture yang ada tidak berubah sama sekali.

## 3. Non-Goals (v1)

- Lebih dari **dua** orang per dompet (keluarga atau kos). Data model sudah siap untuk N orang, tapi v1 dibatasi 1 pemilik + 1 anggota.
- Berbagi dompet **Tabungan**. Advance, alokasi pelunasan, dan friction preview terlalu personal untuk dirancang ulang sekarang.
- Transfer dari atau ke dompet bersama. Patungan dicatat sebagai `INCOME` (§4.4).
- Membayar tagihan atau memberi pinjaman dari dompet bersama.
- Notifikasi real-time ("Rani baru mencatat Rp 45.000"). Cukup refetch saat app dibuka atau difokuskan (perilaku TanStack Query yang sudah ada).
- Hak akses granular (read-only member, approval). Di v1 anggota setara dengan pemilik untuk urusan mencatat.
- Kategori milik anggota sendiri di dompet bersama (§4.3).

---

## 4. Aturan akses (NORMATIF)

### 4.1 Peran

| Peran | Siapa | Disimpan di |
|---|---|---|
| `OWNER` | User yang membuat dompet | `wallets.user_id` (tidak berubah) |
| `MEMBER` | User yang menerima undangan | `wallet_members` (tabel baru) |

Pemilik **TIDAK** disimpan di `wallet_members`. `wallets.user_id` tetap satu-satunya sumber kebenaran untuk kepemilikan, jadi tidak perlu backfill data lama.

### 4.2 Siapa boleh apa

| Aksi | OWNER | MEMBER |
|---|---|---|
| Lihat dompet di switcher, Home, Minggu, Bulan, Riwayat | ✅ | ✅ |
| Catat `SPEND` / `INCOME` | ✅ | ✅ |
| Ubah / hapus transaksi yang **dia catat sendiri** | ✅ | ✅ |
| Ubah / hapus transaksi yang dicatat **orang lain** | ✅ | ❌ (404) |
| Atur budget bulanan | ✅ | ✅ |
| Ganti nama, warna, ikon, atau arsipkan dompet | ✅ | ❌ |
| Buat / cabut undangan, keluarkan anggota | ✅ | ❌ |
| Keluar dari dompet | — | ✅ |
| Kelola kategori yang dipakai dompet ini | ✅ (lewat Pengaturan miliknya) | ❌ |
| Transfer, bayar tagihan, beri pinjaman dari/ke dompet ini | ❌ (422) | ❌ (422) |

Pemilik boleh mengubah atau menghapus transaksi anggota karena pemilik yang bertanggung jawab atas dompetnya, misalnya membereskan salah catat. Anggota hanya boleh mengubah catatannya sendiri.

> **Keputusan terbuka D1:** apakah anggota juga boleh mengubah transaksi pemilik (setara penuh)? Usulan v1: **tidak**. Lebih mudah dilonggarkan nanti daripada diperketat setelah user terbiasa.

### 4.3 Kategori

Kategori milik user (`categories.user_id`), sedangkan dompet bersama dipakai dua user. Aturannya:

- Transaksi di dompet bersama **HARUS** memakai kategori `DATE_BUDGET` milik **pemilik dompet**.
- `assertCategoryOwned` untuk dompet bersama memeriksa `category.userId === wallet.userId`, bukan `=== currentUser`.
- Client mengambil daftar kategori lewat `GET /api/wallets/:walletId/categories` (§7.4), bukan `GET /api/categories`, setiap kali dompet aktif adalah dompet bersama.

### 4.4 Patungan

Pasangan yang patungan mencatat setorannya sebagai `INCOME` dengan catatan, misalnya "Patungan Desember". Ini sudah didukung engine (diperlakukan seperti transfer masuk), jadi tidak butuh kind baru.

### 4.5 Kepemilikan baris (keputusan inti)

Semua baris di dompet bersama (`transactions`, `monthly_budgets`) **HARUS** disimpan dengan `user_id = wallets.user_id`, yaitu milik pemilik, siapa pun yang mencatat. Siapa yang mencatat disimpan di kolom baru `transactions.recorded_by_user_id`.

Kenapa:

- Semua query, index (`idx_txn_merchant`), dan relasi yang ada mengasumsikan semua baris di satu dompet punya `user_id` yang sama. Asumsi itu tetap benar.
- Kalau anggota menghapus akunnya (falahlaz/date-budget-tracker#26), `ON DELETE CASCADE` dari `users` **tidak** ikut menghapus riwayat dompet bersama. `recorded_by_user_id` cukup jadi `NULL` (`ON DELETE SET NULL`), dan UI menampilkan "Mantan anggota".
- Kalau pemilik menghapus akunnya, dompet beserta seluruh isinya ikut terhapus, sama seperti dompet biasa. Dialog konfirmasi hapus akun **HARUS** menyebut bahwa pasangannya akan kehilangan akses.

### 4.6 Pintu akses (aturan keamanan)

- `WalletsService.findOwned` **TIDAK BERUBAH** dan tetap hanya untuk pemilik. Semua endpoint yang tidak disebut di §4.2 sebagai boleh untuk MEMBER (transfer, tagihan, pinjaman, tabungan, edit dompet) tetap memakai `findOwned`, jadi anggota otomatis mendapat 404 tanpa perlu kode tambahan.
- Fungsi baru `findAccessible(userId, walletId) → { wallet, role }` dipakai **hanya** di endpoint yang secara eksplisit boleh untuk MEMBER. Default-nya tertutup.
- Akses yang ditolak dijawab **404**, bukan 403, mengikuti konvensi yang ada (403 akan membocorkan bahwa barisnya ada).
- `WalletsService.resolve(userId, undefined)` tetap mengarah ke dompet **default milik user sendiri**. Dompet bersama tidak pernah menjadi default bagi anggota.

### 4.7 Premium

- Membuat undangan **HARUS** Premium (`@RequiresPremium('shared_wallet')` → 402).
- Anggota **TIDAK** perlu Premium.
- Satu user Premium boleh membagikan beberapa dompet, masing-masing dengan maksimal 1 anggota.
- Satu user boleh menjadi anggota **maksimal 1** dompet bersama di v1, supaya switcher tetap sederhana.

**Kalau Premium pemilik berakhir:**

- Dompet tetap terbagi dan data tidak hilang.
- Anggota menjadi **hanya-baca**: endpoint tulis untuk MEMBER dijawab 402 `PREMIUM_REQUIRED` dengan `reason: "OWNER_PLAN_EXPIRED"`.
- Pemilik tetap bisa menulis seperti biasa, karena dompet itu tetap dompetnya.
- Begitu pemilik memperpanjang Premium, anggota otomatis bisa menulis lagi. Tidak ada status yang perlu dipulihkan karena pengecekan dilakukan saat request.

> **Keputusan terbuka D2:** tenggang waktu (grace period) 7 hari sebelum anggota jadi hanya-baca? Usulan: ya, `premium_until + 7 hari`, supaya telat bayar sehari tidak langsung memutus pasangan.

---

## 5. Alur undangan

### 5.1 Membuat undangan

1. Pemilik membuka dompet Date Budget → menu dompet → **"Ajak pasangan"**.
2. Server membuat token acak 32 byte dan menyimpan **hash SHA-256**-nya saja (pola yang sama dengan `refresh_tokens`). Undangan berlaku **7 hari** dan **sekali pakai**.
3. Membuat undangan baru **mencabut** undangan aktif sebelumnya untuk dompet itu. Satu dompet hanya punya satu undangan aktif.
4. Client menampilkan link `https://<domain>/gabung/<token>` dengan tombol **Bagikan** (Web Share API, cadangannya **Salin link**). Teks bawaannya: *"Yuk kelola budget kencan bareng di Tanggal Tua: <link>"*.

### 5.2 Menerima undangan

1. Pasangan membuka link.
   - Kalau belum login: diarahkan ke login atau daftar, lalu kembali ke `/gabung/<token>`. Token disimpan di `sessionStorage`, bukan di query string halaman login.
2. Halaman konfirmasi: *"{Nama pemilik} mengajak kamu mengelola dompet **{nama dompet}** bareng."* dengan tombol **Gabung**.
3. `POST /api/wallet-invites/accept`.
4. Setelah berhasil, dompet bersama langsung menjadi dompet aktif dan user diarahkan ke Home.

### 5.3 Penolakan undangan

Setiap kondisi di bawah dijawab dengan kode yang jelas dan pesan UI yang ramah:

| Kondisi | HTTP | `code` | Pesan UI |
|---|---|---|---|
| Token tidak ada, kedaluwarsa, sudah dipakai, atau dicabut | 404 | `INVITE_INVALID` | "Link undangan ini sudah tidak berlaku. Minta link baru ke pasanganmu." |
| Penerima adalah pemilik dompet | 422 | `INVITE_OWN_WALLET` | "Ini dompetmu sendiri." |
| Dompet sudah punya anggota | 409 | `WALLET_FULL` | "Dompet ini sudah dipakai berdua." |
| Penerima sudah anggota dompet bersama lain | 409 | `ALREADY_MEMBER_ELSEWHERE` | "Kamu sudah tergabung di dompet bersama lain. Keluar dulu dari sana." |
| Dompet sudah diarsipkan | 404 | `INVITE_INVALID` | (sama dengan baris pertama) |

Endpoint terima undangan **HARUS** kena rate limit, karena token bisa ditebak-tebak (lihat `login-throttler.guard.ts`).

> **Catatan:** pengecekan Premium pemilik dilakukan saat undangan **dibuat**, bukan saat diterima. Kalau Premium pemilik habis di antara keduanya, undangan tetap bisa diterima, lalu anggota langsung masuk mode hanya-baca (§4.7). Ini disengaja supaya pasangan tidak bingung kenapa link-nya gagal.

### 5.4 Berhenti berbagi

- **Pemilik mengeluarkan anggota:** `DELETE /api/wallets/:walletId/members/:userId`, dengan konfirmasi.
- **Anggota keluar:** `DELETE /api/wallets/:walletId/members/me`, dengan konfirmasi.

Dalam kedua kasus:

- Semua transaksi yang dicatat anggota **TETAP ADA** di dompet. Itu riwayat uang dompet tersebut, dan menghapusnya akan mengubah carry-over semua bulan.
- Atribusinya tetap nama anggota, ditampilkan dengan label "(sudah keluar)".
- Dompet hilang dari switcher anggota. `resolveActiveWalletId` di client sudah jatuh ke dompet default kalau dompet yang tersimpan tidak ada lagi, jadi tidak perlu kode tambahan.

---

## 6. Data model (NORMATIF)

### 6.1 DDL

```sql
-- Siapa saja selain pemilik yang boleh memakai sebuah dompet.
CREATE TABLE wallet_members (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  wallet_id  INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  role       ENUM('MEMBER') NOT NULL DEFAULT 'MEMBER',
  joined_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_wallet_member (wallet_id, user_id),
  KEY idx_wallet_member_user (user_id),
  CONSTRAINT fk_wmember_wallet FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE,
  CONSTRAINT fk_wmember_user   FOREIGN KEY (user_id)   REFERENCES users (id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Undangan sekali pakai. Token mentah tidak pernah disimpan.
CREATE TABLE wallet_invites (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  wallet_id   INT UNSIGNED NOT NULL,
  created_by  INT UNSIGNED NOT NULL,
  token_hash  CHAR(64) NOT NULL,
  expires_at  DATETIME NOT NULL,
  accepted_by INT UNSIGNED NULL,
  accepted_at DATETIME NULL,
  revoked_at  DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invite_token (token_hash),
  KEY idx_invite_wallet (wallet_id),
  CONSTRAINT fk_invite_wallet   FOREIGN KEY (wallet_id)   REFERENCES wallets (id) ON DELETE CASCADE,
  CONSTRAINT fk_invite_creator  FOREIGN KEY (created_by)  REFERENCES users (id)   ON DELETE CASCADE,
  CONSTRAINT fk_invite_accepter FOREIGN KEY (accepted_by) REFERENCES users (id)   ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Siapa yang mencatat. NULL = pemilik baris (semua data lama) atau anggota yang sudah menghapus akunnya.
ALTER TABLE transactions
  ADD COLUMN recorded_by_user_id INT UNSIGNED NULL AFTER user_id,
  ADD KEY idx_txn_recorded_by (recorded_by_user_id),
  ADD CONSTRAINT fk_txn_recorded_by FOREIGN KEY (recorded_by_user_id) REFERENCES users (id) ON DELETE SET NULL;
```

### 6.2 Aturan

- `recorded_by_user_id` **HARUS** diisi untuk **setiap** transaksi baru, termasuk di dompet pribadi (berisi user itu sendiri). Data lama dibiarkan `NULL` dan dibaca sebagai "dicatat oleh pemilik".
- Membedakan "data lama" dari "anggota yang menghapus akunnya": kalau `NULL` **dan** dompet itu pernah punya anggota, UI menampilkan "Mantan anggota". Kalau tidak, nama pemilik.
- Batas 1 anggota per dompet dan 1 keanggotaan per user ditegakkan di service, di dalam DB transaction dengan `SELECT … FOR UPDATE` pada baris dompet. Ini pola yang sama dengan "satu goal aktif per dompet" di v2 §9.3.
- Migrasi ini murni penambahan (add-table / add-column), jadi `down.sql`-nya cukup `DROP`. `down.sql` **HARUS** menolak jalan kalau `wallet_members` masih berisi baris, supaya rollback tidak diam-diam mencabut akses orang.

---

## 7. API contract (NORMATIF)

Semua endpoint butuh bearer token. Error mengikuti format `AppException` yang ada.

### 7.1 Undangan

```
POST   /api/wallets/:walletId/invites          OWNER, Premium
  → 201 { inviteUrl, expiresAt }               token mentah hanya muncul di sini, sekali
  → 402 PREMIUM_REQUIRED                       bukan Premium
  → 422                                        dompet bukan DATE_BUDGET, atau diarsipkan

GET    /api/wallets/:walletId/invites/active   OWNER
  → 200 { expiresAt, createdAt } | 204         tanpa token, hanya status

DELETE /api/wallets/:walletId/invites/active   OWNER → 204

GET    /api/wallet-invites/:token              user login; untuk halaman konfirmasi
  → 200 { walletName, walletColor, ownerDisplayName, expiresAt }
  → 404 INVITE_INVALID

POST   /api/wallet-invites/accept   { token }  user login, rate-limited
  → 200 { wallet }                             shape sama dengan item GET /api/wallets
  → 404 | 409 | 422                            lihat §5.3
```

### 7.2 Anggota

```
GET    /api/wallets/:walletId/members          OWNER atau MEMBER
  → 200 [{ userId, displayName, role: 'OWNER'|'MEMBER', joinedAt }]

DELETE /api/wallets/:walletId/members/:userId  OWNER → 204
DELETE /api/wallets/:walletId/members/me       MEMBER → 204
```

### 7.3 Perubahan endpoint yang sudah ada

| Endpoint | Perubahan |
|---|---|
| `GET /api/wallets` | Ikut mengembalikan dompet tempat user menjadi MEMBER. Field tambahan di setiap item: `access: 'OWNER' \| 'MEMBER'`, `sharing: null \| { partnerDisplayName, readOnly }` |
| `GET /api/wallets/:id/reports/*` | Pakai `findAccessible`. Laporan bulan menambah field aditif `byRecorder: [{ userId \| null, displayName, amount, count }]`, yang hanya terisi untuk dompet yang pernah dibagikan |
| `GET/PUT/DELETE /api/wallets/:id/budgets/*` | Pakai `findAccessible`. Menulis budget di dompet bersama mengikuti §4.7 (hanya-baca → 402) |
| `POST /api/transactions` | Pakai `findAccessible` kalau `walletId` diisi. Hanya `SPEND`/`INCOME` yang boleh untuk dompet bersama (kind lain → 422). Baris disimpan dengan `userId` milik pemilik dan `recordedByUserId` milik pencatat |
| `GET /api/transactions` | Pakai `findAccessible`. Setiap item menambah `recordedBy: { userId \| null, displayName } \| null` |
| `GET /api/transactions/merchants` | Pakai `findAccessible`. Saran merchant diambil dari dompet itu, jadi pasangan saling melihat tempat yang pernah dicatat |
| `GET/PATCH/DELETE /api/transactions/:id` | Baris ditemukan kalau `userId = saya` **atau** dompetnya bisa saya akses. PATCH dan DELETE mengikuti tabel §4.2 |
| `POST /api/transfers`, bills pay, loans | Tetap `findOwned`. Dompet bersama sebagai sumber atau tujuan → 422 `SHARED_WALLET_NOT_SUPPORTED`, termasuk untuk pemiliknya |
| `PATCH/DELETE /api/wallets/:id` | Tetap `findOwned`, jadi anggota mendapat 404 |

Field baru semuanya **aditif**. Client lama yang mengabaikannya tetap berjalan.

### 7.4 Kategori dompet

```
GET /api/wallets/:walletId/categories          OWNER atau MEMBER
  → 200 kategori DATE_BUDGET milik pemilik dompet (tanpa yang diarsipkan)
```

---

## 8. Frontend & UX

### 8.1 Switcher dompet

- Dompet bersama menampilkan avatar inisial dua orang dan sub-label **"Bareng {nama pasangan}"**, baik di sisi pemilik maupun anggota.
- Kalau nama dompet bentrok (dua-duanya punya "Kencan"), sub-label itu yang membedakan.

### 8.2 Menu dompet (pemilik)

- Dompet pribadi menampilkan **"Ajak pasangan"**. Untuk user gratis, item ini tetap tampil dan membuka paywall dari #30, dengan judul "Kelola budget kencan berdua".
- Dompet bersama menampilkan **"Anggota"**: daftar 2 orang, tombol "Keluarkan", dan status undangan aktif dengan tombol "Cabut link".

### 8.3 Menu dompet (anggota)

- Item "Ganti nama", "Arsipkan", dan sejenisnya disembunyikan.
- Ada item **"Keluar dari dompet ini"**.

### 8.4 Riwayat & detail transaksi

- Setiap baris di dompet bersama menampilkan avatar kecil pencatat. Di dompet pribadi tidak ada perubahan.
- Detail transaksi: "Dicatat oleh {nama}". Tombol ubah dan hapus disembunyikan kalau user tidak berhak (§4.2). Server tetap menegakkan aturan yang sama.

### 8.5 Halaman Bulan

Ada kartu baru **"Siapa yang bayar"** (dari `byRecorder`), misalnya: Falah Rp 1.240.000 (62%) · Rani Rp 760.000 (38%). Teks tetap ditampilkan sehingga warna bukan satu-satunya penanda, mengikuti aturan aksesibilitas di README.

### 8.6 Mode hanya-baca

Kalau `sharing.readOnly = true`:

- Banner di atas Home: *"Premium {nama pemilik} sudah berakhir, jadi dompet ini hanya bisa dilihat untuk sementara."*
- Tombol tambah (+) dinonaktifkan dan diberi penjelasan. Tombolnya tidak disembunyikan.

### 8.7 Route baru

- `/gabung/:token`: halaman konfirmasi (§5.2). Bisa dibuka tanpa login. Kalau belum login, alurnya diteruskan ke login atau daftar.

---

## 9. Edge cases (WAJIB ditangani eksplisit)

| # | Kasus | Perilaku |
|---|---|---|
| E1 | Pemilik dan anggota mencatat bersamaan | Tidak ada konflik, karena tiap catatan adalah baris baru. `carry_out_cached` dinolkan oleh mekanisme yang sudah ada |
| E2 | Anggota menghapus transaksinya di bulan lalu | Sama dengan pemilik: soft delete, dan cache carry-over bulan itu serta bulan sesudahnya dinolkan |
| E3 | Pemilik mengarsipkan dompet bersama | Diizinkan, dengan konfirmasi "Pasanganmu juga tidak akan melihat dompet ini lagi". Keanggotaan tetap ada (dibuka lagi kalau dompet dipulihkan) |
| E4 | Pemilik mengarsipkan kategori yang dipakai anggota | Sama dengan aturan arsip kategori yang ada: transaksi lama tetap menampilkan kategori itu, tapi kategori itu tidak bisa dipilih lagi |
| E5 | Anggota membuka link undangan kedua untuk dompet yang sama | 409 `WALLET_FULL`, kecuali dia sendiri anggotanya → 200, idempoten, langsung diarahkan ke dompet |
| E6 | Pemilik mengubah dompet bersama jadi default | Diizinkan. Default hanya berlaku bagi pemilik |
| E7 | Anggota dikeluarkan saat app-nya sedang terbuka | Request berikutnya mendapat 404. Client membuang cache dompet itu dan jatuh ke dompet default dengan toast "Kamu sudah tidak tergabung di {dompet}" |
| E8 | Undangan dibuat, lalu dompet dihapus | Cascade menghapus undangan, jadi link terbaca sebagai `INVITE_INVALID` |
| E9 | Timezone berbeda antara pemilik dan anggota (setelah falahlaz/date-budget-tracker#27) | "Hari ini" untuk dompet bersama mengikuti **timezone pemilik**, supaya keduanya melihat jatah yang sama |

---

## 10. Non-functional requirements

- **Keamanan:** setiap endpoint di §7.3 **HARUS** punya test e2e yang membuktikan bahwa (a) user lain yang bukan anggota mendapat 404, dan (b) anggota yang sudah dikeluarkan mendapat 404.
- **Performa:** `findAccessible` hanya menambah satu query terindeks (`uq_wallet_member`). `GET /api/wallets` hanya menambah satu join.
- **Privasi:** anggota hanya melihat dompet bersama. Dompet pribadi pemilik, tagihan, pinjaman, dan tabungannya **tidak pernah** terlihat. Ini dijamin karena endpoint-endpoint tersebut tetap memakai `findOwned` atau query `userId = saya`.
- **Kebijakan Privasi** (falahlaz/date-budget-tracker#29) **HARUS** menjelaskan bahwa data dompet bersama terlihat oleh kedua anggotanya dan ikut terhapus kalau pemiliknya menghapus akun.

---

## 11. Metrik keberhasilan

- **Adopsi:** ≥ 30% user Premium membuat undangan dalam 30 hari pertama.
- **Konversi undangan:** ≥ 60% undangan diterima.
- **Keaktifan:** di ≥ 50% dompet bersama, **kedua** anggota mencatat minimal 1 transaksi per minggu.
- **Konversi:** jumlah user gratis yang membuka paywall "Ajak pasangan", lalu yang upgrade.

(Membutuhkan analytics yang menghormati privasi, P2 #5 di `docs/revamp-assessment.md`. Sampai itu ada, hitung langsung dari tabel `wallet_invites` dan `wallet_members`.)

---

## 12. Acceptance criteria & test plan

### 12.1 Unit

- `findAccessible`: pemilik → `OWNER`, anggota → `MEMBER`, bukan anggota → 404, dompet diarsipkan → mengikuti aturan yang ada.
- Aturan izin §4.2 sebagai fungsi murni `canEditTransaction(role, recordedBy, me)`, diuji dengan tabel lengkap.
- Pembuatan dan validasi token: hash, kedaluwarsa, dan sekali pakai.
- Aturan hanya-baca §4.7: `premium_until` lewat, di dalam grace, dan sesudah grace.

### 12.2 E2E (supertest)

| # | Skenario |
|---|---|
| SW1 | Pemilik Premium membuat undangan → pasangan menerima → keduanya melihat angka `reports/today` yang identik |
| SW2 | Anggota mencatat `SPEND` → `carryOut` pemilik berubah persis sebesar itu, dan invariant v2 tetap berlaku |
| SW3 | Anggota mencoba mengubah transaksi pemilik → 404 |
| SW4 | Pemilik menghapus transaksi anggota → berhasil |
| SW5 | User gratis membuat undangan → 402 |
| SW6 | Token kedaluwarsa, sudah dipakai, dicabut, atau milik sendiri → kode sesuai §5.3 |
| SW7 | Anggota memakai dompet bersama di transfer, bills pay, loans, `PATCH /wallets/:id` → 422 atau 404 |
| SW8 | Anggota dikeluarkan → semua endpoint dompet itu 404, dan transaksinya tetap ada di laporan pemilik |
| SW9 | Premium pemilik habis (lewat grace) → anggota mendapat 402 untuk menulis dan tetap bisa membaca. Pemilik tetap bisa menulis |
| SW10 | Anggota menghapus akun (#26) → transaksinya tetap ada dengan `recordedBy = null` |
| SW11 | User ketiga yang bukan anggota mengakses setiap endpoint di §7.3 dengan `walletId` dompet bersama → 404 di semua endpoint |
| SW12 | Kategori: anggota memakai kategori miliknya sendiri di dompet bersama → 422. Memakai kategori pemilik → berhasil |

### 12.3 Client (Vitest)

- `resolveActiveWalletId` dengan dompet bersama yang hilang dari daftar.
- Label "Bareng {nama}" dan "(sudah keluar)".
- Tombol ubah dan hapus disembunyikan sesuai §4.2.

### 12.4 Definition of Done

- Semua test di atas hijau, dan semua test yang sudah ada (unit, e2e, client) tetap hijau **tanpa diubah** kecuali untuk field aditif.
- Golden fixture A–F dan property test 1000 kasus tidak disentuh.
- `migration.sql` + `down.sql` sudah dijalankan maju-mundur di database berisi data.
- README punya bagian **Dompet bersama** setara bagian Transfers dan Savings.

---

## 13. Rencana implementasi

Urutan dibuat supaya setiap langkah bisa di-merge sendiri tanpa merusak yang sudah ada.

| Milestone | Isi | Bisa di-merge sendiri? |
|---|---|---|
| **M0** | Fondasi Premium (#30): `plan`, `premium_until`, `@RequiresPremium`, paywall sheet | Ya, issue terpisah |
| **M1: Skema & pintu akses** | Migrasi §6. `findAccessible` + `canEditTransaction`. `recorded_by_user_id` diisi untuk semua transaksi baru. Belum ada cara untuk berbagi, jadi perilaku app tidak berubah | Ya |
| **M2: Undangan & anggota (backend)** | Endpoint §7.1 dan §7.2. Rate limit. Test SW1, SW5, SW6, SW8 | Ya, belum ada UI |
| **M3: Endpoint yang ada jadi member-aware** | Semua baris tabel §7.3 + §7.4. `byRecorder`. Penolakan 422 untuk transfer, tagihan, dan pinjaman. Test SW2–SW4, SW7, SW11, SW12 | Ya |
| **M4: Client** | Switcher, menu dompet, `/gabung/:token`, atribusi di Riwayat, kartu "Siapa yang bayar", kategori dari §7.4 | Ya |
| **M5: Premium & hanya-baca** | `@RequiresPremium` di pembuatan undangan, aturan §4.7 + grace, banner hanya-baca. Test SW9, SW10 | Ya |
| **M6: Rilis** | README, update Kebijakan Privasi (#29), uji coba dengan 2–3 pasangan sebelum dibuka untuk semua user Premium | — |

**Risiko utama dan mitigasinya:**

- *Ada endpoint yang terlewat dan membocorkan data:* mitigasinya adalah desain tertutup secara default (§4.6) ditambah test SW11 yang menyapu semua endpoint.
- *Cache carry-over basi di sisi pasangan:* tidak ada cache per user. Cache ada di `monthly_budgets` per dompet, dan TanStack Query di client sudah refetch saat fokus.

---

## 14. Keputusan terbuka

| # | Pertanyaan | Usulan |
|---|---|---|
| D1 | Anggota boleh mengubah transaksi pemilik? | Tidak (v1) |
| D2 | Grace period setelah Premium pemilik habis? | 7 hari |
| D3 | Batas anggota per dompet? | 1 (v1). Skema sudah siap untuk N |
| D4 | Dompet Tabungan bersama? | Tidak di v1. Evaluasi setelah metrik §11 terkumpul |
| D5 | Masa berlaku undangan? | 7 hari |
