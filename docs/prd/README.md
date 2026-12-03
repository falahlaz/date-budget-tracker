# PRD fitur Premium

Dokumen di folder ini **menambah** `PRDdatebudgettracker.md` (v1.1) dan PRD v2. Tidak ada yang menggantikan keduanya. Di tiap dokumen, bagian yang ditandai **NORMATIF** berlaku seperti di PRD utama.

| Dokumen | Issue | Status |
|---|---|---|
| [Dompet bersama (pasangan)](./dompet-bersama.md) | falahlaz/date-budget-tracker#31 | Draft |
| [Ekspor laporan (CSV & PDF)](./ekspor-laporan.md) | falahlaz/date-budget-tracker#32 | Draft |

Backlog Premium lain (belum ada PRD): #33 Pengingat tagihan · #34 Insight & tren · #35 Parser scan struk tambahan.

## Urutan pengerjaan yang diusulkan

1. **#30 Fondasi Premium** (plan, `premium_until`, `@RequiresPremium`, paywall, CLI aktivasi manual). Semua fitur di bawah butuh ini.
2. **#32 Ekspor laporan.** Lebih kecil, risikonya rendah (hanya membaca data), dan jadi fitur pertama yang menguji paywall.
3. **#31 Dompet bersama.** Lebih besar dan menyentuh pintu akses ke data. Kolom `dicatat_oleh` di CSV #32 sudah disiapkan untuk fitur ini.

Integrasi payment gateway (Midtrans/Xendit) belum punya issue. Sampai itu ada, Premium diaktifkan lewat CLI dari #30.

## Sebelum Premium dibuka untuk umum

Item P0 di `docs/revamp-assessment.md` (#24–#29) tetap harus beres lebih dulu. Paling penting adalah reset password (#24): user yang sudah membayar tapi tidak bisa login adalah masalah besar.
