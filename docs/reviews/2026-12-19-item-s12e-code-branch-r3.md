# Review CODE branch r3 — item S12e parity fixes

Reviewed commit: `114ee27f3` · Reviewer: Codex CLI `codex exec -s read-only`, `gpt-6-luna`, effort `medium` · Slices (≤3 files each, after r2 slices stopped early): c4a, c4b, c2a, c2b, c3. Round 2 record: c2 and c3 dispositions APPROVED (partial read), c4 BLOCKED (read refused); see the r2 outputs quoted at the end.

## Slice c4a

Verdict: REVISE

Summary

[Certain] The migration code copies the required source timestamps and leaves actor columns unchanged in the inspected paths. The test file misses the required NULL `updated_at` fallback case for an RM item.

Findings

- **F1 — medium —** `apps/api/src/test/scripts/item-migration/apply-timestamps.test.ts:17` — The standalone RM test uses a non-NULL `updated_at`, so it does not verify the requirement that NULL `updated_at` falls back to `created_at`. Add a test with NULL and assert the resulting RM item’s `updated_at` equals its `created_at`.

Coverage

[Certain] Reviewed FG and RM item timestamps, paired RM behavior, supplier row timestamps, recipe timestamps, and recipe line timestamps. The item staging code sets RM `updated_at` to `rm.updated_at ?? rm.created_at` at `apps/api/scripts/item-migration/stage-items.ts:35`. Actor columns are not assigned from legacy rows in these paths.

Limitations

Read only the three requested files. Did not inspect cited main code or run git, tests, or gates, as instructed.

## Slice c4b

Verdict: APPROVED

Summary: **[Certain]** Kode yang dibaca memenuhi perilaku BR27 untuk pencocokan `need_from_issuance`, penghitungan semua aturan yang cocok, penghapusan satu kali dari daftar GAP, dan pelaporan GAP yang cocok dengan beberapa aturan.

Findings: Tidak ada.

Coverage: **[Certain]** Ditinjau rentang `intended.ts` 200–280, rentang `intended-relations.ts` 1–10 dan 560–600, seluruh `gap-report.ts`, dan seluruh `gap-report.test.ts`. Tes memeriksa hitungan per aturan, penghapusan satu kali, daftar aturan ganda, tabel laporan, dan ketiadaan tabel saat tidak ada GAP semacam itu.

Limitations: **[Certain]** Peninjauan dibatasi pada file dan rentang yang Anda tentukan. Tidak menjalankan Git, tes, atau gate.

## Slice c2a

Verdict: APPROVED

Summary

[Certain] The reviewed code displays BOM usage for FG mode history and recipe safety average, while leaving planning inputs unchanged.

Findings

None.

Coverage

- Reviewed the specified implementation lines, test file, and cited `main` code.
- The test covers BOM usage totals for regular and Others RM items, plus unchanged planned values after FG issuance is deleted.

Limitations

- No tests or gates run, as requested.

## Slice c2b

Verdict: REVISE

Summary

**[Likely]** `open_po_monthly` and `work_order_po_gaps` match the cited `main` logic in the reviewed code. The dialog filters open item PO lines by `po_date` month and orders by date, PO number, then line.

Findings

- **None.**

Coverage

Reviewed the requested monthly and gap queries, dialog query and pagination, and the supplied tests. The queries are batched; no query-in-loop or unbounded dialog result was found.

Limitations

**[Certain]** The supplied monthly test file has no negative coverage for dialog ordering or pagination, cancelled quantities, work-order cancellation, ineligible work-order type/status, or the 24-month/12-month window boundaries for gaps. The limited file scope does not establish whether other tests cover these cases.

**[Certain]** The requested format requires `APPROVED` only when no high or medium finding remains open. No high or medium finding was identified.

## Slice c3

Verdict: REVISE

Summary

[Certain] Daftar RM, rekap, dan print tanpa filter channel menyertakan item RM aktif tanpa baris. Saya menemukan satu celah cakupan untuk CSV periode dan satu perilaku pengisian sel nol yang tidak cocok dengan syarat.

Findings

- **id: BR26-1, severity: medium, path:** [issuance.rm-all-items.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-parity-mandalika/apps/api/src/test/item/issuance/issuance.rm-all-items.test.ts:117), **evidence:** Tes laporan periode hanya memanggil `reportIssuancePeriodRows` dengan tujuan `"print"`. Tidak ada verifikasi CSV periode maupun CSV rekap untuk item tanpa baris, padahal BR26 mencakup CSV kedua tab. **fix:** Tambahkan tes untuk tujuan `"csv"` pada kedua tab; pastikan hasil CSV memuat item tanpa baris dan nilai nol.
- **id: BR26-2, severity: low, path:** [issuance-report.shared.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-parity-mandalika/apps/api/src/modules/application/item/issuance/issuance-report.shared.ts:226), **evidence:** Untuk periode tanpa baris, sel periode diisi `null` melalui `periodQty.get(key) ?? null`, meskipun komentar menyebut “zero cells”. Total dan sel channel menggunakan nol. **fix:** Pastikan sel periode tanpa baris dihasilkan sebagai nol jika “zero cells” berarti nol, lalu tambahkan asersi tes atas sel periode tersebut.

Coverage

[Certain] Kode yang ditinjau memakai `LEFT JOIN` untuk RM tanpa filter channel, mempertahankan `INNER JOIN` saat filter channel digunakan, dan tetap memakai `INNER JOIN` untuk FG. Tes mencakup daftar berfilter, item di Trash, pengurutan/paginasi, pencarian, rekap, dan print.

Limitations

[Certain] Saya hanya membaca file dan rentang yang ditentukan. Saya tidak menjalankan git, tes, atau gate. Item tanpa baris dapat menghasilkan `null` pada sel periode di laporan; saya tidak memeriksa implementasi serialisasi CSV di luar berkas yang diizinkan.

## Round 2 outputs (code-r2)

### c23

Verdict: APPROVED
Summary: [Certain] Penolakan c2 F1 terverifikasi: query dialog memfilter bulan berdasarkan `po.po_date`, sama dengan perilaku `main`. Penolakan c3 F1 juga terverifikasi: urutan SQL dan nilai `updated_at` mengikuti perilaku `main`. Saya tidak menemukan temuan high atau medium pada bagian tambahan yang sempat diperiksa.
Findings:
Coverage: `docs/reviews/2026-12-19-item-s12e-code-branch-r1.md:1-150`; `apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts:320-400`
Limitations: Tidak sempat membaca file pembanding `main`, file c2 lainnya, file c3, atau ketiga file tes yang diminta. Persetujuan untuk seluruh c2 dan c3 belum didukung oleh cakupan pemeriksaan ini.

### c4

Verdict: BLOCKED
Summary: [Certain] Saya belum dapat menyelesaikan review sesuai cakupan yang diminta. Instruksi sesi menetapkan sandbox read-only, tetapi hanya menyebutkan berkas kode tertentu; beberapa berkas penting untuk membandingkan perubahan dengan aturan dan dokumentasi belum dibaca.
Findings:
- id: F1
  severity: medium
  rule: -
  path: -
  evidence: Review belum mencakup berkas gate, laporan gap, tes, entri `intended-slices.json`, plan, module docs, aturan D09/D14, atau diff c4.
  fix: Berikan sesi read-only yang dapat membaca semua jalur yang diminta, lalu lanjutkan review sesuai batas satu berkas per perintah.
Coverage: `apps/api/scripts/item-migration/stage-items.ts` (baris 1–150); `apps/api/scripts/item-migration/stage-suppliers-recipes.ts` (baris 1–150).
Limitations: Tidak menjalankan git, tes, atau gate. Tidak dapat menetapkan apakah temuan kode ada tanpa membaca berkas tersisa.

## Dispositions (fixed in the test commit after `a468fe9f9`; docs commits `a468fe9f9`, `bfdf6fa26` add the QA rerun and the ID9 scope)

- c4a F1 (medium) — Accepted. New test "AC42: an RM with NULL updated_at gives its item the RM created_at as updated_at".
- c4b — APPROVED.
- c2a — APPROVED.
- c2b — no finding; the limitations (cancelled quantity, Work Order status and type, window boundary) are covered by two new tests in `rm-open-po.monthly.test.ts`.
- c3 BR26-1 (medium) — Accepted. New test "the RM period CSV and rekap CSV hold the item without rows with a zero total".
- c3 BR26-2 (low) — Rejected. `main` writes `null` for a period without a quantity (`main` `inventory/issuance/rm/issuance.service.ts:543`, `?? null`); BR26 says "as main". The total and channel cells are 0 on both builds.
