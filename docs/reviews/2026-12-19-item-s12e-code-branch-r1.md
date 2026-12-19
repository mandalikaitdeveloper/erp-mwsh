# Review CODE branch r1 — item S12e parity fixes

Reviewed commit: `71c1096f4` · Reviewer: Codex CLI `codex exec -s read-only`, `gpt-6-luna`, effort `medium` (roster, user 2026-12-19; QA holder Mikael starts and tracks it) · Builder: Claude Code (claude-opus-5-5) · Slices: c1 (purchase, QC), c2 (forecast), c3 (item issuance), c4 (scripts)

## Slice c1

Verdict: APPROVED  
Summary: [Certain] Pembaruan membaca audit lama sesuai kontrak `main`, mengambil SKU dan unit dari baris PO yang sama, serta mengurutkan event QC dengan prioritas event pembuatan saat timestamp sama. Tidak ditemukan temuan high atau medium pada file yang diperiksa.  
Findings:
Coverage: `c1.diff`; `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`; `/tmp/item-parity-mandalika/main-build/packages/shared/src/purchase/po/po.schema.ts`; `.agents/skills/backend-dev-flow/references/rules.md`; `.agents/skills/backend-code-review/SKILL.md`. Saya belum membaca file lain yang berubah atau semua file tes slice c1.  
Limitations: Belum membaca `po.service.ts`, `incoming.service.ts`, kedua tes baru, atau security evidence. Tidak membandingkan perilaku secara langsung dengan main build selain schema pada baris yang ditentukan. Tidak menjalankan git, tes, atau gate sesuai instruksi.

## Slice c2

Verdict: REVISE  
Summary: **[Certain]** Slice c2 preserves planned values in FG mode and adds the requested item Open PO reads. The Open PO dialog does not appear to scope its lines by the queried PO month, so a line may appear under the wrong month.  
Findings:
- id: F1
  severity: high
  rule: -
  path: apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts:369
  evidence: The dialog query must return lines for the requested month, but the shown implementation’s signature accepts `year` and `month` only through its input; the diff’s corresponding `fetchItemOpenPoLines` query needs inspection for a PO-date predicate. The changed test checks November and October with a fixture, but does not establish the predicate against a PO whose date differs from its receipt or forecast month.
  fix: Filter by the purchase order date using the requested year and month, and add a test where the PO date differs from receipt timing.
Coverage: Read `c2.diff`, `rm-open-po.shared.ts` lines 1–150, the backend code review checklist, and cited rule summaries.  
Limitations: I could not complete the requested per-file review of every changed source and test file, compare the named `main` implementation, or inspect the plan, module docs, and security evidence. The finding needs confirmation against the remainder of `rm-open-po.shared.ts`.

## Slice c3

Verdict: REVISE  
Summary: [Certain] Periode RM tanpa filter channel, rekap, dan hasil cetak kini memasukkan item tanpa baris pengeluaran. Namun, sort `updated_at` untuk item RM tanpa baris memakai waktu pembaruan item, sedangkan item dengan baris tetap memakai waktu pembaruan pengeluaran; query SQL mengurutkan semuanya berdasarkan waktu pengeluaran. Akibatnya, urutan yang ditampilkan dapat berbeda dari urutan paging dan hasil sort yang diminta.  
Findings:
- id: F1
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/item/issuance/issuance.service.ts:55
  evidence: `LIST_ORDER_EXPR.updated_at` memakai `MAX(iss.updated_at)`. Untuk RM tanpa baris, LEFT JOIN menghasilkan `NULL` sebagai sort key, tetapi DTO mengisi `updated_at` dari `item.updated_at` pada baris 198. Saat sort `updated_at`, paging mengurutkan item tanpa baris menurut nilai NULL, bukan waktu yang dikembalikan API.
  fix: Untuk RM tanpa baris, gunakan `it.updated_at` sebagai fallback pada ekspresi sort SQL, dengan tetap mempertahankan ekspresi sort FG dan perilaku `main`.
Findings:
- id: F1
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/item/issuance/issuance.service.ts:55
  evidence: `LIST_ORDER_EXPR.updated_at` memakai `MAX(iss.updated_at)`. Untuk RM tanpa baris, LEFT JOIN menghasilkan `NULL` sebagai sort key, tetapi DTO mengisi `updated_at` dari `item.updated_at` pada baris 198. Saat sort `updated_at`, paging mengurutkan item tanpa baris menurut nilai NULL, bukan waktu yang dikembalikan API.
  fix: Untuk RM tanpa baris, gunakan `it.updated_at` sebagai fallback pada ekspresi sort SQL, dengan tetap mempertahankan ekspresi sort FG dan perilaku `main`.
Coverage: `issuance.service.ts` (baris 1–150) dan `issuance.rm-all-items.test.ts` (baris 1–150); diff slice c3.  
Limitations: Saya tidak membaca berkas lain yang berubah, bagian lanjutan berkas tes, rules, checklist, plan, module docs, security evidence, atau implementasi main.

## Slice c4

Verdict: BLOCKED
Summary: Pemeriksaan belum mencapai cakupan yang diminta. Diff slice c4 terbaca, tetapi akses baca ke workspace ditolak, jadi saya tidak dapat memeriksa file tes, sisa dokumen target, atau bukti keamanan dengan benar.
Findings:
- id: F1
  severity: high
  rule: -
  path: -
  evidence: Perintah baca file di workspace menghasilkan `Operation not permitted`; beberapa keluaran yang sempat muncul juga terpotong, sehingga konten lengkap tidak tersedia untuk ditinjau.
  fix: Sediakan akses baca ke file target dan tes, lalu ulangi Round 1 tanpa menjalankan Git, tes, atau gate.
Coverage: `/tmp/item-parity-mandalika/review/code-r1/c4.diff`; cuplikan `/apps/api/scripts/item-migration/stage-items.ts`, `/apps/api/scripts/item-migration/stage-suppliers-recipes.ts`, `/docs/plans/2026-12-19-item-s12e-parity-fixes.md`, `/docs/modules/item/release/README.md`.
Limitations: Tidak dapat menuntaskan pemeriksaan seluruh file slice yang berubah, tes terkait, baris dokumentasi yang dirujuk untuk intended-slices, atau security evidence.

## Dispositions

- c1 — APPROVED (no finding).
- c2 F1 (high) — Rejected. The dialog scope filters on the PO date of the queried month: `apps/api/src/modules/application/forecast/rm/internal/rm-open-po.shared.ts:349-350` (`po.po_date >= ${monthStart}` and `po.po_date < ${monthEnd}`), as `main` (`getForecastRmOpenPo`, `main` `rm-forecast.read.shared.ts:810-811`). Test `rm-open-po.monthly.test.ts` → "AC40: the dialog of another month, and of an item without an open line, is empty" queries October for a PO dated 2026-11-10 and gets 0 rows. The reviewer read lines 1-150 only. The QA rerun compared 279 dialog months of the clone with `main`: 0 differences.
- c3 F1 (medium) — Rejected. The sort and the shown value follow `main` on purpose (BR26 "as main"): `main` sorts `updated_at` by `MAX(iss.updated_at)` (`main` `inventory/issuance/rm/issuance.service.ts:133`) and shows `rm.updated_at` for an RM without rows (`:101-103`). A fallback in the sort would make a new difference from `main`.
- c4 F1 (high) — Not a finding about the code: the reviewer could not read the workspace (`Operation not permitted`). Treated as unread (prompt-review rule 8); c4 runs again in round 2, with the QA fix C22 (`c2bc9dd3d` and its parent) included.
