# Stock opname — CODE review whole branch r5

- Reviewed commit: `5827320639fe15a7d3cfb4130f74e7837fec6359`
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, four delta slices (the cap round)
- Scope: delta `44b6922a8..5827320639fe15a7d3cfb4130f74e7837fec6359` (live QA fixes, BR17, records)

## Slice E1

Verdict: REVISE  
Summary: [Certain] Endpoint lookup memakai dua guard yang ditetapkan dan hanya mengembalikan `slug` serta `name`. [Likely] Hasilnya tetap tidak dibatasi jumlahnya, sehingga melanggar aturan pagination.

Findings:
- id: F1
  severity: medium
  rule: D10, S22
  path: apps/api/src/modules/application/purchase/tracking/tracking.service.ts:250
  evidence: `findMany` mengambil semua Warehouse aktif dengan `stock_role: "QC_INCOMING"` tanpa `take` atau pagination. Komentar “a handful of rows” tidak membatasi jumlah data.
  fix: Tambahkan query pagination dengan `GetPagination` dan batas `take` di schema bersama, lalu sesuaikan pemanggil lookup.

Coverage: Delta tersimpan, hunk yang relevan; `apps/api/src/lib/stock-ledger.ts:181–207`; `apps/api/src/modules/application/purchase/tracking/tracking.route.ts:55–126`; `tracking.controller.ts:28–39`; `tracking.service.ts:247–255`; `stock-ledger.opname-freeze.test.ts:75–104`; `tracking.qc-warehouses.test.ts:1–96`; `permission-dependencies.ts:118–160`; `purchase-capabilities.ts:25–56`; `tracking.schema.ts:313–321`; `permission-dependencies.test.ts:44–134`; bagian revisi rencana yang ditentukan.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Delta dan bukti tersimpan yang ditinjau, bukan hasil verifikasi langsung.

## Slice E2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada delta slice yang ditinjau. Renderer hitungan memakai komponen stabil dan context, sehingga perubahan draft tidak mengganti tipe renderer atau remount tabel.

Findings:
- Tidak ada temuan.

Coverage: `item-table.tsx:1–283`; `item-columns.tsx:1–247`; `dialogs.tsx:1–176`; `detail.test.tsx:1–636`; `data.tsx:87–92, 150–300, 300–450`; `rules.md:FD08, FD10, FQ07`; `DESIGN.md:650–690`; hunks terkait di `/tmp/stock-opname/code-branch-r5/delta.diff:444–734, 903–1098, 1259–akhir`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Tidak menilai temuan di luar delta slice, kecuali yang berseverity high.

## Slice E3

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan baru pada delta slice ini. Perbaikan lookup, izin Tandai Tiba, dan fokus sel hitungan sesuai dengan bukti yang dibaca.

Findings:
- none

Coverage: `tracking.service.ts:1–140`; `tracking.queries.ts:1–45, 438–475`; `use.incoming.ts:1–110`; `tracking-arrival-dialog.tsx:1–189`; `tracking-shipments-section.tsx:1–141`; tes opsi gudang QC `:1–104`; tes Tandai Tiba `:1–84`; `routes.wizard.test.ts:1–120`; `use.permission-editor.test.tsx:1–240`; `permission-selection.test.ts:1–150`; sel dan tabel hitungan `item-columns.tsx:1–240`, `item-table.tsx:1–280`; tes fokus `detail.test.tsx:455–515`; aturan frontend-auth, katalog aturan, dan bagian pola layar `docs/DESIGN.md`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Implementasi endpoint backend hanya diperiksa melalui hunk pada diff tersimpan, bukan dengan membuka file sumbernya.

## Slice E4

Verdict: REVISE  
Summary: [Certain] Consumer, permission, status, and lookup details cocok dengan sumber kode. Dokumentasi API belum mencantumkan kode respons yang dikirim endpoint.

Findings:
- id: F1
  severity: medium
  rule: module-documentation — Contract-ready gate 3
  path: docs/modules/purchase/receipt-flow/api.md:19
  evidence: Endpoint menjelaskan isi respons dan status error `401, 403`, tetapi tidak mencantumkan sukses `200` atau kode error. Controller mengirim status `200`; sumber error menetapkan `UNAUTHORIZED` dan `FORBIDDEN`.
  fix: Cantumkan `200` untuk sukses dan `401 UNAUTHORIZED`, `403 FORBIDDEN` untuk error.
- id: F2
  severity: low
  rule: module-documentation — Coverage
  path: docs/modules/purchase/receipt-flow/README.md:187
  evidence: Baris C4 dan C13 di baris 196 masih mencakup BR1–BR15 dan AC1–AC20, padahal delta menambah BR17 dan AC22–AC24.
  fix: Perbarui rentang BR dan AC pada C4 dan C13 agar mencakup persyaratan baru.
- id: F3
  severity: low
  rule: module-documentation — One fact, one place
  path: docs/modules/purchase/receipt-flow/ui.md:3
  evidence: Metadata Requirements masih menyebut BR1–BR15 dan AC1–AC20. Dokumen ini kini memuat elemen lookup BR17 dan AC22.
  fix: Perbarui rentang Requirements untuk mencakup BR17 dan AC22.

Coverage: `delta.diff:1464–1585`; `README.md:1–232`, `api.md:1–83`, `ui.md:1–180` pada `docs/modules/purchase/receipt-flow/`; `docs/modules/rbac/README.md:1–89`; `docs/modules/warehouse/access-scope/README.md:1–389`; `docs/modules/warehouse/stock-opname/README.md:1–120, 210–245`; `docs/plans/2026-11-22-stock-opname-gudang.md:103–128`; `tracking.route.ts:1–100`, `tracking.controller.ts:25–42`, `tracking.service.ts:240–265`, `permission.ts`, `errors.ts:1–40`; `module-documentation/SKILL.md:1–120`; `writing-standard.md`; bukti RED dan catatan review round 4.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Dispositions

- E1 F1 (medium, D10): accepted in part. The lookup feeds one select; the branch already caps the stock opname PJ options at 50
  without paging. Fix: a hard cap of 100 rows with a stable order (`59c9febce`), test with 101 rows (RED then GREEN). `api.md` states the cap.
- E4 F1 (medium): accepted. `api.md` names 200 and `401 UNAUTHORIZED`, `403 FORBIDDEN` (`307178c0d`).
- E4 F2, F3 (low): accepted. Coverage C4, C13 and the ui.md Requirements line cover BR17 and AC22–AC24 (`307178c0d`).

The cap round returned REVISE and every accepted finding is fixed: one scope-limited round r6 (`fix-only`) closes the loop (review-loop step 7).
