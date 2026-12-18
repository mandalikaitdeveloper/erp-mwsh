# Item S12c-1 — CODE review be r2

Reviewed SHA: f04dfcfe2 · codex gpt-6-luna high · delta 19ff2daa7..f04dfcfe2 (12 files) in 2 slices · Verdict: REVISE

## Slice d1

Verdict: REVISE  
Summary: [Certain] Dua hal masih perlu diperbaiki: bukti scan belum mencatat hasil untuk commit yang ditinjau, dan perhitungan X1 mengabaikan konversi unit pada baris resep. Skip untuk FG DISCONTINUE tanpa forecast tampak fail-closed.

Findings:
- id: F1
  severity: high
  rule: backend-security-review evidence protocol
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:49
  evidence: Bukti hanya menyebut scan akan dijalankan pada commit yang sudah dikomit, lalu menetapkan PASS pada baris 50. Tidak ada hasil scan atau Re-review untuk commit `f04dfcfe2`.
  fix: Catat hasil `check:security` pada commit yang ditinjau, lalu tetapkan status sesuai hasilnya.
- id: F2
  severity: medium
  rule: T8/N2
  path: apps/api/scripts/item-gate/intended-relations.ts:206
  evidence: X1 menghitung kebutuhan side B dengan `quantity` mentah. Ekspor resep juga tidak menyertakan `unit_id` atau rasio konversinya. Namun, perhitungan API memakai `lineRatio` dan `itemBomProduct`; misalnya, quantity 1 dalam unit berasio 12 menghasilkan kebutuhan 12, sementara gate mengharapkan 1. Nilai yang salah pada hasil API dapat cocok dengan ekspektasi gate yang juga salah.
  fix: Ekspor dan terapkan rasio unit resep saat membangun kebutuhan X1, lalu tambahkan kasus unit konversi yang menguji nilai dan GAP.

Coverage: Membaca tiga chunk sesuai urutan; meninjau relasi X1, ekspor resep dan open PO, aturan N2, tes X1 serta T8c, bukti security, dan fixture legacy. Skip DISCONTINUE hanya berlaku saat forecast tidak ada pada kedua sisi; bila forecast ada pada salah satu sisi, relasi berhenti dan tidak menghapus GAP. Pembersihan mencakup tabel legacy dan dokumen LEGACY, bukan hanya baris yang dibuat tes; ukuran dan master bersama dihapus berdasarkan ID fixture.
Limitations: Tidak menjalankan tes, scan, atau Git sesuai instruksi. Fixture cleanup yang diperiksa berada di luar lima file delta slice ini.

## Slice d2

Verdict: REVISE
Summary: **[Certain]** X1 kini mencocokkan nilai hasil hitung, kasus DISCONTINUE tanpa forecast tidak menyembunyikan selisih nyata, dan temuan slug serta FG Forecast manual sudah diperbaiki. Dua temuan masih terbuka: bukti scan keamanan belum mencatat hasil, dan cleanup fixture menghapus dokumen stok di luar fixture migrasi.

Findings:
- id: F1
  severity: high
  rule: backend-security-review evidence protocol
  path: docs/reviews/2026-12-18-item-s12c1-be-security.md:49
  evidence: Baris 49 menyatakan `check:security` akan dijalankan; baris 50 tetap menetapkan `Status: PASS`. Tidak ada hasil scan yang tercatat untuk commit tinjauan `f04dfcfe2`.
  fix: Catat hasil `check:security` pada commit tinjauan, lalu tetapkan status bukti berdasarkan hasil tersebut.
- id: F2
  severity: medium
  rule: -
  path: apps/api/src/test/scripts/item-migration/legacy-fixture.ts:305
  evidence: `wipeLegacyWorld()` menghapus semua `stockConditionDocument` tanpa filter. Tabel ini tidak punya `stock_domain`, dan tes lain membuat dokumen di tabel yang sama, misalnya `apps/api/src/test/inventory/stock-condition/stock-condition.routes.test.ts:107-113`. Cleanup dapat menghapus baris milik tes lain.
  fix: Batasi penghapusan pada ID atau penanda fixture yang dibuat tes migrasi. Tambahkan tes cakupan untuk memastikan dokumen stok dari fixture lain tetap ada.

Coverage: Membaca empat chunk delta secara berurutan; memeriksa temuan round 1, implementasi X1 dan aturan relasi N2, tes Others, konversi slug lintas grup, serta cleanup fixture dan bukti keamanan. Skip DISCONTINUE aman: baris FG aktif di side A tanpa forecast membuat X1 menolak relasi; bila tak ada forecast di kedua sisi, kontribusinya nol di kedua sisi. Baris `no_gap` dan `covered_by` tidak menghapus GAP; X1 membandingkan kedua nilai hasil hitung. Tidak menjalankan tes.
Limitations: Tidak menjalankan tes, gate, scan keamanan, atau Git sesuai instruksi; hasil runtime tidak diverifikasi.

## Dispositions

- Scan record (d1-F1, d2-F1, high): accepted; orchestrator scan at f04dfcfe2: `security-quality: PASS`; the fix records it with a Re-review line.
- d1-F2 (medium): accepted; export the recipe line unit ratio and apply it in the X1 computation; test with a converted unit.
- d2-F2 (medium): accepted; the fixture deletes only the stock condition documents it created (by id or marker); scope test.
- DISCONTINUE skip: judged fail-closed by d1 and d2; no change.
