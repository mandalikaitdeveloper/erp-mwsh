# Review DESIGN r2 — item S12e parity fixes

Reviewed commit: `bfcc77200` · Reviewer: Codex CLI `codex exec -s read-only`, `gpt-6-luna`, effort `medium` · Slices: d1 (delta of r1), d2a, d2b, d3a, d3b (first full read of the r1 slices d2 and d3, split smaller)

## Slice d1

Verdict: REVISE  
Summary: AC41 menghitung nilai history dan rata-rata safety dengan benar: 100 × 0,3 = 30; 30 ÷ 4 = 7,5. Namun AC47 belum menetapkan cara menguji kesamaan nilai sebelum dan sesudah perubahan untuk seluruh field yang disebut.  
Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:242
  evidence: AC47 menyatakan `need`, `safety_stock`, `effective_safety_stock`, `net_stock`, `available_stock`, dan `recommendation_quantity` “are equal before and after”, tetapi tidak menetapkan nilai pembanding atau bagaimana menjalankan kedua keadaan. Kasus FO-GOR juga berpotensi berbenturan dengan AC41: mapper menetapkan `effective_safety_stock` item non-Others sama dengan `recipeSafetyStockAvg` saat FG Forecast aktif, sedangkan `applyRmPlanning` menetapkan `effective_safety_stock` dari `ctx.sourceSafety`. Kriteria ini tidak menjelaskan jalur atau mode yang menghasilkan nilai yang dibandingkan.
  fix: Tentukan mode, input stok, safety, need, dan supply untuk kedua item; nyatakan nilai sebelum/sesudah yang diharapkan, atau batasi perbandingan pada field dan jalur yang benar-benar berubah.
Coverage: `docs/reviews/2026-12-19-item-s12e-design-r1.md` (bagian d1 dan dispositions); `/tmp/item-parity-mandalika/review/design-r2/delta-bfcc77200.diff`; `docs/modules/item/release/README.md` (AC41, AC47); `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` (baris 40–80); `apps/api/src/modules/application/forecast/rm/internal/rm-planning.read.shared.ts` (baris 78–160).  
Limitations: Tidak memeriksa temuan baru di luar delta, sesuai batasan slice. Tidak menjalankan tes.

## Slice d2a

Verdict: REVISE
Summary: [Certain] BR23 and BR24 describe planned behavior, while the current implementation still returns empty Open PO data and zero FG-mode history. [Certain] AC39 also does not provide enough Work Order and allocation data to calculate the asserted parity result.
Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:239
  evidence: AC39 specifies one PO line with 100 KG ordered and 40 received, but provides no approved GENERAL Work Order or allocation. `work_order_po_gaps` only includes approved GENERAL Work Orders with allocations whose non-cancelled allocated quantity is positive and differs from Work Order quantity (main-build `rm-forecast.read.shared.ts`, lines 122–128).
  fix: Add an approved GENERAL Work Order and allocation to the fixture, and state the expected gap result; otherwise test parity only for `open_po_monthly`.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/forecast/rm-items/api.md:15
  evidence: The document labels S12e BR23/BR24 “planned,” but the adjacent API row marks `/open-po` “implemented (S3b-1)” without clearly limiting that status to the earlier empty behavior. Current `getForecastRmOpenPo` returns an empty page (`apps/api/.../rm-forecast.read.shared.ts:342–360`), and FG mode builds zero history (`...:146–153`).
  fix: Mark the BR23 behavior as planned in the endpoint status and clarify that S3b-1 implemented only the empty placeholder; identify BR24’s current implementation status.
Coverage: `docs/modules/forecast/rm-items/api.md` lines 1–60; `docs/modules/forecast/rm-items/README.md` ID6 and ID12; `docs/modules/item/release/README.md` BR23, BR24, AC39, AC40, AC41, AC47; current `rm-forecast.read.shared.ts` lines 130–200 and 330–360; main-build `rm-forecast.read.shared.ts` lines 60–200 and 775–860; main-build `rm-usage.shared.ts` lines 1–40.
Limitations: Read only the specified files and ranges. Did not inspect other code, docs, or the production clone; did not run tests or commands that modify files.

## Slice d2b

Verdict: REVISE
Summary: [Certain] BR26 and AC43 describe zero-row RM items as visible, but the current item issuance service filters out items with no issuance rows. The referenced main-build query uses a left join, so it supports the stated behavior.
Findings:
- id: F1
  severity: high
  rule: BR26
  path: docs/modules/item/release/README.md:190
  evidence: BR26 requires live RM items “also without issuance rows (zero cells).” The current service’s inner join to `item_issuances` excludes those items; its result builder also drops entries with no rows (`issuance.service.ts:129–132, 160–162`). AC43 therefore cannot pass against this implementation.
  fix: Mark the behavior as planned until implemented, or implement the RM zero-row list behavior before treating BR26 and AC43 as satisfied.
Coverage: `docs/modules/item/issuance/api.md` lines 1–14; `docs/modules/item/issuance-mode/api.md` lines 1–20; `docs/modules/item/release/README.md` BR26 and AC43; current item issuance service lines 120–200; main-build RM issuance service lines 150–210.
Limitations: [Certain] Reviewed only the requested issuance slice and code excerpts. Did not inspect the plan, run tests, or review other slices.

## Slice d3a

Verdict: REVISE  
Summary: [Certain] BR22–BR29 mencatat keputusan yang bisa ditinjau, tetapi beberapa masih berstatus `draft` sementara narasi menyebutnya sebagai perbaikan yang diterapkan atau keputusan final. Klaim BR22 tentang bentuk audit cocok dengan skema `main` yang diperiksa, tetapi mapper pada commit yang ditinjau masih hanya mem-parse bentuk item baru.  
Findings:
- id: F1
  severity: high
  rule: -
  path: docs/modules/item/release/README.md:186
  evidence: BR22 berstatus `draft`, sedangkan AC36–AC38 dan AB7 mengharapkan pembacaan bentuk audit lama; mapper `mapPurchaseOrderTimeline` mem-parse `row.after` dengan `PurchaseOrderAmendAuditSchema`, yang hanya menerima `sku`, `item_name`, dan `unit_name` (`apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts:559–562`; `packages/shared/src/purchase/po/po.schema.ts:461–476`). Skema `main` memakai `rm_name` (`/tmp/item-parity-mandalika/main-build/packages/shared/src/purchase/po/po.schema.ts:465–466`). Karena itu, bentuk audit `main` yang menjadi alasan BR22 masih ditolak saat dibaca.
  fix: Terapkan atau rencanakan perubahan mapper secara eksplisit, lalu selaraskan status BR22 dan AC36–AC38 dengan status implementasinya.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:192–193
  evidence: BR28 menyatakan semua kelas selisih tercatat, tetapi Q53 di baris 440–441 menyebut perbaikan timeline sudah diterapkan dan BR29 berstatus `draft`. Kode yang diperiksa mengurutkan `audit_events` dengan `created_at`, lalu `id` (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:225–228`); cuplikan itu belum membuktikan urutan alur kedatangan yang diwajibkan BR29.
  fix: Selaraskan status BR28–BR29 dan catatan Q53. Pastikan bukti desain atau implementasi menjelaskan urutan event kedatangan sebelum menandainya diterapkan.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/item/release/README.md:432–438
  evidence: Q51 menyebut keputusan dicatat di README `purchase/po-qc-items`, tetapi lokasi baris ID8–ID9 pada berkas itu membahas endpoint integrasi dan benturan posting ledger. Tidak ada catatan Q51 pada baris yang diminta; catatan keputusan justru berada di release README ini.
  fix: Tambahkan Q51 ke lokasi yang dirujuk, atau ubah rujukan agar menunjuk ke catatan keputusan yang benar.
Coverage: `docs/modules/purchase/po-qc-items/README.md` (baris 1–150 dan ID8–ID9); `docs/modules/purchase/po-qc-items/api.md` (baris 25–60); bagian terkait BR22, BR29, AC36–AC38, AC46, AB7, Q51 dari `docs/modules/item/release/README.md`; bagian terkait `STOCK_INSUFFICIENT` dan Daftar dari `docs/modules/warehouse/item-stock/api.md`; bagian terkait ID7 dari `docs/modules/outlet/items/README.md`; `purchase-order.mapper.shared.ts` (baris 536–600); kedua skema PO (rentang yang diminta); `incoming.service.ts` (baris 225–235).  
Limitations: Pembacaan `api.md` dan beberapa hasil pencarian dipotong oleh batas keluaran alat. Tidak menjalankan tes atau Git; audit dibatasi pada berkas dan rentang yang disebutkan.

## Slice d3b

Verdict: REVISE
Summary: **[Certain]** Beberapa angka cocok dengan ringkasan sumber audit, tetapi laporan salah menyatakan jumlah resep yang berbeda dan menghilangkan kelas selisih yang belum punya keputusan. Karena itu, klaim bahwa setiap kelas terpetakan belum terpenuhi.
Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/item/release/parity-audit-mandalika.md:50
  evidence: Laporan menyebut “85 lines; 10 recipes”; sumber master menyebut “10 recipes not created” di C10 dan menandai angka pengembangan 9 sebagai berbeda. Namun, klaim umum ini tidak membedakan 10 resep yang tidak dibuat dari 256 resep yang dibandingkan atau menjelaskan dasar hitungnya.
  fix: Nyatakan eksplisit bahwa 10 resep tidak dibuat pada audit ini, dan pertahankan pembeda jumlah pengembangan bila relevan.
- id: F2
  severity: high
  rule: -
  path: docs/modules/item/release/parity-audit-mandalika.md:49
  evidence: Kelas “Stock history before the cutover not on item screens | 2,901 cells | data.md ID2” tidak dipetakan ke BR22–BR29 atau Q43–Q54. Ringkasan master juga mencatat kelas lain tanpa record, termasuk `distribution_percentage` pada detail item (374) dan urutan supplier.
  fix: Tambahkan keputusan Q yang mencakup kelas tersebut atau keluarkan dari klaim audit bahwa setiap kelas memiliki record atau keputusan.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/item/release/parity-audit-mandalika.md:5
  evidence: Status menyebut “fixes planned (README BR22–BR28, Q43–Q52)”, tetapi isi report juga merujuk BR29 dan Q53–Q54 sebagai keputusan/fix. README memuat BR22–BR29 dan Q43–Q54.
  fix: Selaraskan rentang status dengan cakupan keputusan dan perbaikan yang benar.
Coverage: docs/modules/item/release/parity-audit-mandalika.md; docs/modules/item/release/README.md (baris hasil pencarian Q43–Q54 dan BR22–BR29); /tmp/item-parity-mandalika/audit/master/summary.md; /tmp/item-parity-mandalika/audit/po/summary.md (baris 1–40); /tmp/item-parity-mandalika/rules/notes.md
Limitations: Tidak memeriksa implementasi atau file di luar slice yang ditentukan.

## Dispositions (fixed in `758d1b4d3` and `c0ab4a02b`)

- d1 F1 (medium) — Accepted. AC47 is now a two-read test: delete the 2026-11 issuance, read again; the planned fields are equal and only the display fields change. In FG mode the mapper takes the stored FG safety for a non-Others item (`rm-forecast.mapper.utils.ts:68-72`) and `applyRmPlanning` sets the planned fields (`rm-planning.read.shared.ts:123-128`).
- d2a F1 (medium) — Accepted. AC39 adds an APPROVED GENERAL Work Order (2026-12, 80 KG) with an allocation of 100 KG and states the gap, the monthly value, and the dialog row. The PO status is PARTIALLY_RECEIVED after the receipt (state guard, L528).
- d2a F2, d2b F1, d3a F1 (medium, high, high) — Accepted in part. The design describes planned behavior; the code at the reviewed commit is unchanged on purpose (no code before the start bundle, flow §5). To remove the reading that BR22–BR29 are in force, their status is now `planned` with the plan link (was `draft`). The endpoint rows already say "S12e … planned".
- d3a F2 (medium) — Accepted in part. Q53 now says "Applied to BR29 (planned)". BR28 claims records, not implementation.
- d3a F3 (medium) — Rejected. `docs/modules/purchase/po-qc-items/README.md:297-298` hold ID8 and ID9; the reviewer read lines 1-150 only. Q51 now names "README ID8" to make the target exact.
- d3b F1 (medium) — Accepted. The report says "85 lines dropped; 10 of 256 recipes not created (the development rehearsal had 9)".
- d3b F2 (high) — Accepted in part. The stock history class maps to the existing record data.md ID2 (user Q5); `distribution_percentage` and supplier order are in Q52 (report §5 last row). The report §5 now says that a record is an existing ID, BR, or Q row of S12a–S12c or a new S12e decision.
- d3b F3 (medium) — Accepted. The status line names BR22–BR29 and Q43–Q54.

Candidate lessons: a reviewer that reads a slice by line range misses rows later in the file (d3a F3); name the line numbers of each row to check.
