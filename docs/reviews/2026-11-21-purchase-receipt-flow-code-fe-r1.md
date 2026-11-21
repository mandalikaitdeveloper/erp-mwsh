# Purchase Receipt Flow — CODE fe review r1

- Reviewed commit: `643a55290` (branch `feature/purchase-order-tracking-fe`); diff `cb8344277..643a55290 -- apps/web/`
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE
Summary: [Certain] Ada satu temuan medium: pengguna dengan izin Tandai Tiba yang tercantum di desain dapat membuka dialog tanpa izin untuk memuat pilihan gudang QC. Saya juga menemukan dua temuan low pada harga manual dan petunjuk QC Incoming yang masih menyebut jalur lama.

Findings:
- id: CF1-F1
  severity: medium
  rule: FS01, FU04
  path: [apps/web/src/features/qc/incoming/use.incoming.ts:35]
  evidence: Tandai Tiba hanya memeriksa izin `tracking:write`, izin `receive` kategori PO, dan `qc:incoming:create`. Jika pengguna tidak punya `warehouse:read`, pilihan QC memakai daftar Incoming, yang memerlukan `qc:incoming:read`. Tanpa kedua izin baca, kueri gagal, pilihan gudang kosong, dan tidak ada pesan error karena `loaded` tetap false. Matriks izin di `ui.md` §Permission matrix tidak mencantumkan izin baca tersebut sebagai prasyarat Tandai Tiba.
  fix: Pastikan pengguna yang dapat menandai tiba memiliki sumber pilihan gudang yang bisa dibaca. Selaraskan prasyarat izin dengan desain dan tampilkan error bila sumber pilihan gagal dimuat.
- id: CF1-F2
  severity: low
  rule: BR10
  path: [apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:122]
  evidence: Perlindungan harga manual membandingkan nilai dengan placeholder `defaultLine().unit_price` (`"0.01"`). Jika pengguna mengetik harga `"0.01"` sebelum memilih RM, efek harga master menganggapnya belum diedit dan menggantinya. Tes F4 memeriksa harga `"777"`, bukan harga yang sama dengan placeholder.
  fix: Lacak edit harga pengguna secara terpisah dari nilai placeholder, lalu tambahkan tes untuk harga `"0.01"` sebelum pemilihan RM.
- id: CF1-F3
  severity: low
  rule: BR1
  path: [apps/web/src/features/qc/incoming/components/index.tsx:31]
  evidence: Subtitle masih mengarahkan pengguna untuk mencatat kedatangan dari detail PO. Empty state di baris 57 memberi arahan serupa. Desain memindahkan Tandai Tiba ke Tracking, dan endpoint create Incoming lama ditolak.
  fix: Ganti kedua arahan dengan petunjuk bahwa kedatangan dimulai dari pengiriman di Tracking.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, lima dokumen modul, plan lengkap dan tugas T10–T16/N5–N6; rule frontend, checklist review/security/auth, DESIGN.md, testing policy, dan seluruh baris OWASP. Pemeriksaan kode mencakup dialog Tandai Tiba, field dan pemetaan error, izin dan flag `viewer_can_follow_up`, request PO tanpa `destination_warehouse_slug`, pembaca destination nullable, opsi handover STANDARD RM/FG dan default terbawa, penghapusan jalur Catat Kedatangan, tes layanan dengan assertion panggilan API, serta skenario key idempotensi, double submit, dan panggilan per baris. Coverage OWASP: Idempotency—tidak ditemukan masalah pada lifecycle key FE; race—tidak ditemukan masalah pada key bersama, race API di luar cakupan; N+1—tidak ditemukan panggilan per baris, assertion layanan diperiksa; A01/API1/API5—temuan izin pada F1, API tidak ditinjau; API7—n/a, tidak ada URL dari input pengguna; A02/API8—n/a, tidak ada perubahan konfigurasi; A03—n/a, tidak ada dependensi baru; A04/API2—n/a, tidak ada perubahan token atau kriptografi; A05—tidak ditemukan injeksi pada kode FE yang ditinjau; A06/API6—temuan prasyarat izin F1; A07—n/a, autentikasi tidak berubah; A08—tidak ditemukan otoritas kuantitas atau status dikirim oleh FE; A09—n/a, tidak ada logging baru; A10—temuan state error pilihan gudang pada F1; API3—tidak ditemukan body wire lokal atau field otoritas; API4—tidak ditemukan tambahan polling atau panggilan per baris; API9—n/a, perubahan inventaris endpoint backend di luar cakupan; API10—n/a, tidak ada API pihak ketiga.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Perubahan `apps/api` dan validasi izin server tidak ditinjau karena di luar cakupan.
```

## Dispositions

- CF1-F1 (medium): Accepted. `useQCWarehouseOptions` (`apps/web/src/features/qc/incoming/use.incoming.ts:28-50`) reads the warehouse master with `warehouse:read`, else recent incomings with `qc:incoming:read`; a failed or forbidden read leaves the picker empty without a message. Fix: the dialog shows a field-level error with "Coba lagi" when the options query fails, and the Tandai Tiba row action shows only when the viewer can read one source (`warehouse:read` or `qc:incoming:read`) in addition to the write keys; ui.md names this read prerequisite.
- CF1-F2 (low): Accepted, cheap. Track a user price edit apart from the placeholder value; test a typed `0.01` before the RM pick.
- CF1-F3 (low): Accepted, cheap. QC Incoming list subtitle and empty state point to the Tracking shipment instead of the PO detail.
