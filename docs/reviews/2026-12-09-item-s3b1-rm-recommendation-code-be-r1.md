# CODE review be r1 — item S3b-1 RM Recommendation

- Reviewed commit: 0c850066a (be track; diff origin/staging..0c850066a -- apps/api/src)
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, `codex exec -s read-only`; 13 slices of at most 10 files

## Slice 1

Verdict: REVISE  
Summary: [Certain] S3b-1 adds the item stock reader and changes legacy Discontinue readers to filter item Work Orders. The checked slice shows a material stock-condition error and an unverified legacy behavior change.

Findings:
- id: F1
  severity: medium
  rule: D08
  path: apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:61
  evidence: `readLiveGoodBalance` applies `Math.max(0, Number(row.qty))` after summing all GOOD balances. If one live warehouse has a negative adjustment and another has positive stock, the sum can be negative and is silently reported as zero. That changes the balance instead of preserving the signed total.
  fix: Return the summed balance without clamping, or confirm the clamp is required by BR8 and enforce the corresponding invariant when writing balances.

- id: F2
  severity: medium
  rule: BR21
  path: apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:61
  evidence: The new `item_id: null` condition deliberately keeps legacy Discontinue Work Orders visible while excluding item Work Orders. The added AC26 test covers this case, but this slice changes other Discontinue readers too; their regression coverage is not visible in the reviewed diff.
  fix: Add tests for each changed legacy reader that confirm its old `rm_id` behavior and its handling of item rows.

Coverage: AGENTS.md (first 150 lines); backend rules index and relevant review checklists; testing policy; complete supplied diff through line 650; slice1.files; current `forecast.stock.shared.ts` through line 150.

Limitations: I did not inspect module docs, the plan, the security evidence, other changed source files, or tests outside this slice. The supplied diff ended at line 650, and the review instructions prohibited Git and tests.

## Slice 2

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Pembacaan item untuk fingerprint, grup, kebutuhan BOM, dan riwayat cocok dengan aturan BR yang ditinjau.

Findings:
- Tidak ada.

Coverage: `recommendation-gate.shared.ts`, `recommendation-stage.shared.ts`, `sign-off-content.shared.ts`, `sign-off-content.test.ts`, `recipe-bom.item.shared.ts`, `recipe-bom.shared.ts`, `history.controller.ts`, `history.service.ts`; tes BOM dan riwayat Work Order; `AGENTS.md`, katalog aturan backend, checklist review, README, `flow.md`, `data.md`, `api.md`, plan T30/T7–T15/N1–N6, dan bukti security review.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. File terhapus dari grup anchor, paired stock, anchor source, dan RM_ENGINE tidak dibuka sesuai instruksi; slice lain tidak ditinjau.

## Slice 3

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada kode yang diperiksa. Ada satu celah uji berseverity low: AC2 belum memastikan RM lama tidak menambah total.

Findings:
- id: F1
  severity: low
  rule: T01/T02
  path: apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts:85
  evidence: Uji AC2 hanya memastikan `result.total >= 1`. Karena itu, uji tetap lolos jika RM lama ikut dihitung.
  fix: Tambahkan assertion total yang membedakan hasil sebelum dan sesudah RM lama dibuat, atau cari SKU/nama RM lama dan pastikan `total` hasilnya nol.

Coverage: `rm-forecast.db.shared.ts`; diff hunks `rm-forecast.mapper.test.ts`, `rm-forecast.mutation.shared.test.ts`, `rm-forecast.work-order.routes.test.ts`, `rm-forecast.work-order.signature.test.ts`; `rm-forecast.read.shared.test.ts`, `rm-forecast.routes.test.ts`, `rm-forecast.run.refusal.test.ts`, `rm-forecast.work-order-correction.service.test.ts`; bagian yang dibaca dari `rm-forecast.work-order.service.test.ts`; bagian relevan README, plan, dan bukti security.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Beberapa berkas uji hanya diperiksa pada hunk diff atau bagian yang relevan.

## Slice 4

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice 4. Pembacaan RM Recommendation dan perubahan status periode membatasi akses ke baris item; kasus yang diperiksa sesuai BR dan AC.

Findings:
- Tidak ada.

Coverage: Diff slice 4; AGENTS.md; aturan backend-dev-flow dan checklist backend-code-review; `rm-planning.scope.shared.ts`, `rm-planning.item-scope.shared.ts`, `rm-planning.source.shared.ts`, `rm-forecast.read.shared.ts`, `rm-forecast.mapper.utils.ts`, `rm-forecast.types.shared.ts`, `rm-forecast.mutation.shared.ts`, `rm-write-eligibility.shared.ts`, `recipe-bom.item.shared.ts`, schema Prisma terkait; README BR dan AC; catatan plan T30, T7–T15 dan ledger.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa semua file dalam diff dan security evidence secara penuh; review difokuskan pada alur baca, isolasi `item_id`, BOM, dan kunci tulis yang terkait.

## Slice 5

Verdict: REVISE  
Summary: **[Certain]** Cleanup pada tes item scope menghapus data untuk SKU tetap yang tidak dibuat oleh tes. Ini dapat mengubah isi database tes dan menghapus resep milik item lain.

Findings:
- id: F1
  severity: medium
  rule: T04
  path: apps/api/src/test/forecast/rm/rm-planning.item-scope.test.ts:29
  evidence: `cleanupAll()` menghapus forecast dan parameter, resep yang memakai item tersebut, saldo stok, lalu item dengan SKU `FO-ALK`, `KTP-GOR`, `KTL-HOL`, dan `KA-0.6MM`. Fungsi ini dipanggil sebelum dan sesudah tes; bila SKU itu sudah ada di database tes, data tersebut ikut terhapus.
  fix: Bersihkan hanya ID item yang dibuat tes ini. Simpan ID hasil pembuatan fixture, lalu hapus baris terkait berdasarkan ID tersebut.

Coverage: AGENTS.md; aturan backend-dev-flow; checklist backend-code-review dan backend-security-review; testing policy; module docs README, flow, data, api; plan tasks T30 dan T7–T15, notes, serta ledger; security evidence; seluruh sembilan file dalam `slice5.files`, termasuk helper dan tes item scope, legacy tester, mutation, read, report, scope, source, dan utils.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak membuka file yang tercantum di `deleted.txt`.

## Slice 6

Verdict: REVISE
Summary: [Certain] `lockWritableItems` permits writes to items that are not planned in FG mode. That allows item IDs outside the visible recommendation scope to receive planning changes.

Findings:
- id: F1
  severity: medium
  rule: BR1, S05
  path: apps/api/src/modules/application/forecast/rm/internal/rm-write-eligibility.shared.ts:90
  evidence: The query accepts every active, non-excluded RM item and flagged FG item, but never checks whether the item has a need source. The only source-based exclusion is for Others RM items at lines 57–76. BR1 says FG mode lists items only when they have a need source; planning mutations call this eligibility check, so a regular RM with no active FG BOM can still be changed by `item_id`.
  fix: In the write transaction, verify that the item belongs to the current planning scope for the active mode. Return 404 when it has no need source, and cover this case in write endpoint tests.

Coverage: Read the backend rule index, backend code and security review checklists, testing policy, target README/flow/API docs, plan tasks T7–T15 and notes, security evidence, all nine files listed in `slice6.files`, and `rm-write-eligibility.shared.ts`. No Git commands, tests, or gates run.
Limitations: I did not inspect every dependency or every test file referenced by the plan. I did not run tests or gates, as requested.

## Slice 7

Verdict: APPROVED  
Summary: [Likely] Tidak ditemukan temuan high atau medium pada berkas slice yang saya periksa. Route catatan memakai permission sebelum validasi; akses item dibatasi pada item yang eligible, dan perubahan catatan dicatat bersama revisinya dalam transaksi.

Findings:
- Tidak ada.

Coverage: `rm-write-eligibility.shared.ts`; `note.route.ts`; `note.service.ts`; `model-history.service.ts`; `rm-write-eligibility.test.ts`; bagian relevan `rm-write-eligibility.race.test.ts`, `note.routes.test.ts`, dan `note.service.test.ts` pada diff; `slice7.diff`; aturan backend, security-review, code-review, dan testing-policy; README modul `forecast/rm-items` (bagian yang terbaca).

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak membaca seluruh module docs, seluruh race test, atau security evidence: berkas evidence yang diminta tidak ditemukan di lokasi yang diberikan. Tidak meninjau berkas terhapus atau menjalankan Git.

## Slice 8

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice 8. Filter `item_id`, penolakan RM run, kunci izin per bucket, dan pembaruan alasan penghapusan item sesuai konteks yang diperiksa.

Findings:
- Tidak ada.

Coverage: Diff lengkap slice 8 untuk `rm-forecast.controller.ts`, `rm-forecast.route.ts`, `rm-forecast.service.ts`, `run.queue.ts`, `run.worker.ts`, `run.controller.ts`, `run.route.ts`, `run.service.ts`, `item-trash.service.ts`, dan `prodev/recommendation.service.ts`; konteks terkait pada `rm-forecast.mutation.shared.ts`; aturan backend; checklist review keamanan dan kode; README modul; tugas BE dan ledger pada plan; serta bukti keamanan backend.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; tidak menjalankan git.

## Slice 9

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada diff slice 9. Filter baru mempertahankan pembacaan Prodev dan alokasi Purchase pada Work Order RM lama; laporan resep memakai helper konversi bersama untuk hasil yang sama.

Findings:
- Tidak ada.

Coverage: Tiga file pada diff slice 9; tes yang terkait Prodev, Purchase item Work Order, dan laporan resep; bagian relevan README BR/AC, `flow.md`, `data.md`, `api.md`, plan T7–T8/N4–N5, serta bukti security review.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil tes dan security gate hanya diperiksa dari catatan yang tersedia; saya tidak memverifikasinya ulang.

## Slice 10

Verdict: APPROVED  
Summary: **[Likely]** Filter `item_id IS NULL` menjaga pembaca Purchase tetap pada Work Order RM lama sesuai BR15 dan BR21. Saya tidak menemukan temuan high atau medium pada diff slice ini.

Findings:
- Tidak ada.

Coverage: `slice10.diff`; `candidates.service.ts`; `candidates.open-work-orders.shared.ts`; `candidates.units.shared.ts`; dokumen `README.md`, `flow.md`, `data.md`, `api.md`; bagian plan T7–T15 dan N1–N6; security evidence yang disebut PASS; serta bagian terkait dari tes Purchase kandidat.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Review ini terbatas pada slice 10 dan konteks yang disebutkan; saya tidak memeriksa file yang tercantum sebagai terhapus.

## Slice 11

Verdict: REVISE  
Summary: **[Certain]** Dua tes mengubah state bersama atau meninggalkan konfigurasi setelah selesai. Ini melanggar independensi tes dan dapat membuat hasil suite bergantung pada urutan atau data awal.

Findings:
- id: F1
  severity: medium
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-issuance-order.test.ts:63
  evidence: Jika item `FO-ALK` sudah ada, tes mengubah `is_others` dan, pada tes pertama, `name`, lalu menautkannya ke recipe baru. `finally` hanya membersihkan item jika item tersebut dibuat oleh tes. Recipe dan perubahan pada item yang sudah ada tertinggal.
  fix: Simpan nilai awal item, hapus recipe yang dibuat tes, lalu pulihkan item di `finally`; atau gunakan fixture FO-ALK khusus dengan SKU unik.
- id: F2
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/rm/fixtures/item-planning.fixture.ts:271
  evidence: Jika `forecastSetting` belum ada, `pinSetting` membuatnya, tetapi `restoreSetting` hanya memulihkan saat `previousSetting` bernilai. Baris baru dengan nilai tes tertinggal.
  fix: Catat apakah baris sebelumnya ada. Jika tidak ada, hapus baris yang dibuat oleh fixture saat memulihkan.

Coverage: Diff slice 11: `rm-item-readers.arch.test.ts`, `buffer.apply.test.ts`, `buffer.finalize.test.ts`, `buffer.sort.test.ts`, `item-planning.fixture.ts`, `prodev-supply.test.ts`, `rm-category-filter.test.ts`, `rm-issuance-order.test.ts`, `rm-model-history.routes.test.ts`, `rm-reset-work-order-eligibility.test.ts`. Juga memeriksa `README.md` (BR/AC terkait), `flow.md`, `data.md`, `api.md`, rencana T7–T15/N4/N6, aturan backend, kebijakan tes, dan bukti keamanan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak membuka file yang dihapus atau meninjau ulang seluruh kode produksi di luar diff slice ini.

## Slice 12

Verdict: APPROVED  
Summary: [Certain] Այս slice-ի diff-ը թեստերի փոփոխություններ է պարունակում։ Նոր approve և correction endpoint-ների 401 ու թույլտվության դեպքերը ծածկված են հարակից route test-երում։

Findings:
- Չկան։

Coverage: `slice12.diff`-ի բոլոր 10 test ֆայլերը, ներառյալ նոր `sign-off.item-work-order.routes.test.ts` և `sign-off.item-key.test.ts`; համեմատել եմ հարակից route test-երը, README-ի BR/AC-ները և պլանի T12 ledger-ը։  
Limitations: Թեստեր կամ gate-եր չեմ գործարկել՝ ըստ հրահանգի։ `flow.md`, `data.md`, `api.md` և պլանի ամբողջական բովանդակությունը չեմ ստուգել, քանի որ այս slice-ի diff-ը միայն test ֆայլերն է ընդգրկում։

## Slice 13

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium pada diff slice 13. Perubahan yang diperiksa berfokus pada tes migrasi, tes hapus item, dan reset fixture; saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- Tidak ada.

Coverage: Diff slice 13; `apps/api/src/test/migration/rm-planning-item-key.migration.test.ts`, `apps/api/src/test/item/item-trash-planning-history.test.ts`, `apps/api/src/test/setup.ts`, serta perubahan pada tes forecast, laporan, activity log, middleware, reset, dan migrasi discontinue yang tercantum dalam diff. Saya juga membaca katalog aturan backend, checklist code review dan security review, serta kebijakan tes.

Limitations: Saya tidak membuka semua berkas modul dan rencana yang disebutkan, karena slice ini hanya mengubah berkas tes dan setup yang tercantum di diff. Saya tidak memverifikasi bukti security PASS secara langsung, menjalankan tes/gate, atau menilai berkas terhapus yang dikecualikan.

## Dispositions

- S1 F1 (medium): rejected with evidence. `item_stock_balances_qty_check` CHECK ("qty" >= 0) (`apps/api/prisma/migrations/20261130215634_item_stock_s7a/migration.sql:79`) holds for every balance row, so a sum of GOOD rows is never negative; the clamp in `readLiveGoodBalance` is a no-op, not a value change.
- S1 F2 (medium): accepted. Add, per changed legacy reader (Discontinue material, Prodev recommendation and Work Orders, Purchase candidates, legacy group map), a test that an item row with `rm_id` NULL is not read and the old row behaves as before (AB1, BR21).
- S3 F1 (low): accepted (exact AC2 total).
- S5 F1 (medium): accepted. `rm-planning.item-scope.test.ts` cleanup deletes by fixed SKUs; clean only the ids the test created.
- S6 F1 (medium): rejected with evidence. The base `rm-write-eligibility.shared.ts:17-26` (25de6dc41) refuses only an Others RM outside every BOM-eligible recipe; a regular RM without a need source was writable. The item version keeps that rule (README BR16: the planning rules stay). Listing (BR1) and write eligibility were already different on the base.
- S11 F1 (medium): accepted. `rm-issuance-order.test.ts` mutates an existing `FO-ALK` item; use a unique fixture SKU or restore the item and delete the recipe it created.
- S11 F2 (low): accepted (`restoreSetting` deletes the row it created).

## Candidate lessons

- Tests that clean by a fixed business key (SKU) delete shared rows; clean by created ids. Check `docs/lessons` for an existing rule before a new one.
