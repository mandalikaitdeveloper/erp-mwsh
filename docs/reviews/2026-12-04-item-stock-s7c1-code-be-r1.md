# CODE review be r1 — item stock S7c1

Reviewed commit: 5efb65678 (feature/item-stock-s7c-v2-be; diff 9688d6b34..5efb65678 -- apps/api, 45 files)
Reviewer: Codex CLI via Orca, model gpt-6-luna, effort high; 10 slices of at most 5 files in parallel (each source with its tests); detached worktree item-stock-s7c-v2-review-be; git status clean after
Author: Claude Code (claude-sonnet-5-5)
Verdict: APPROVED as a round (slices 3–8, 10 APPROVED; slices 1, 2, 9 REVISE; after dispositions no high or medium open, review-loop step 6)

## Dispositions

- B1-F1 low → REJECTED: the two assertLiveTargets calls are in two functions, one each: item-stock-ledger.ts:226 in postItemStockEntries and :260 in changeItemStockReservations.
- B2-F1 medium → REJECTED: the new CHECK is on stock_transfer_items (migration 20261204074143 …/migration.sql:1, reserved_qty <= requested_qty), not on item_stock_balances; a balance shortage is allowed by design (schema.prisma:4043, ADR 0025 D1); the item-stock folder passed after the migration (1238 pass at 5efb65678).
- B9-F1 high → REJECTED as a code defect, ACCEPTED as a low test gap: transfer create and edit lock the items with SELECT … FOR UPDATE that also reads deleted_at (item-stock-ledger.ts:172-174), and resolveItemLines refuses a row with deleted_at (transfer-item.shared.ts:76). Under READ COMMITTED a FOR UPDATE that waited returns the latest committed row version, so a Trash that commits first makes the create refuse; in the other order the Trash guard sees the line (item-trash.shared.ts:43-55). Fix: one held-lock race test for Trash vs create in both orders.

Candidate lesson: a reviewer slice without the call path (B9-F1) or without the migration file (B2-F1) reports a guess; name the lock or constraint file in the slice when a claim depends on it.

## Reply slice 1

Verdict: REVISE
Summary: [Certain] Review menemukan satu query duplikat dalam perubahan ledger reservasi.

Findings:
- id: B1-F1
  severity: low
  rule: D09
  path: apps/api/src/lib/item-stock-ledger.ts:260
  evidence:  memanggil  dua kali berurutan (baris 260 dan 261 pada checkout), sehingga tiap mutasi reservasi mengulang query warehouse dan item yang sama tanpa perubahan state di antaranya.
  fix: Hapus salah satu pemanggilan; pertahankan satu validasi setelah normalisasi.

Coverage: Membaca AGENTS.md, docs/product-context.md, backend-dev-flow rules, backend-code-review, backend-security-review, backend-auth, testing-policy, target docs dan plan S7c1, ledger lengkap, serta empat file test yang ditugaskan; meninjau idempotensi, race locking, query grouping, validasi, dan cakupan test di slice ini.
Limitations: Tidak menjalankan test/gate sesuai instruksi. Satu issue low masih terbuka; tidak menemukan high atau medium pada slice yang diperiksa.
## Reply slice 2

Verdict: REVISE
Summary: [Certain] Daftar list and report calculations match per-Warehouse GOOD availability and shortage rules, and historical summary availability remains null. One test fixture violates the new reservation invariant and can fail once the hand-made CHECK is installed.

Findings:
- id: B2-F1
  severity: medium
  rule: D13, T07
  path: apps/api/src/test/warehouse/item-stock/stock.report.test.ts:419
  evidence:  follows a posting that creates GOOD quantity 6, so the fixture stores  for ; this violates the planned  DB CHECK and makes report tests fail at fixture setup after T7 migration. The same fixture intentionally tests shortage, but the approved invariant appears to constrain reservation to requested transfer quantity, not on-hand quantity; confirm intended CHECK semantics before altering values.
  fix: Adjust the fixture to create a reservation valid under the approved CHECK while preserving a shortage scenario, or revise the CHECK if it is meant to permit over-reservation; add a migration-backed fixture assertion.

Coverage: Reviewed the two shared read/report helpers, service calculations, list/report tests, BR51/BR55, plan BE tasks and backend D09/D12-D14/S11/T07-T09 rules; checked per-request SQL counts and summary null behavior.
Limitations: Did not run tests or gates per instruction; reviewed only this slice and its direct rules/docs, not route authorization or mutation idempotency paths.
## Reply slice 3

Verdict: APPROVED
Summary: [Certain] Reviewed the four slice files against the supplied target commit, S7c1 plan, backend rules, security rules, and test policy. I found no open high or medium findings.

Findings:
- None.

Coverage: apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts; apps/api/src/test/warehouse/item-stock/tab.test.ts; apps/api/src/test/warehouse/item-stock/stock.summary.test.ts; apps/api/src/test/warehouse/item-stock/stock.report.cost.test.ts; checked D09, H04, S01, D12–D14, S11, and applicable module contracts for reservation values, scope, totals, and read consistency.
Limitations: Did not run tests or gates as instructed. The review is limited to this slice and the supplied checkout; no runtime behavior was executed.
## Reply slice 4

Verdict: APPROVED
Summary: Tidak ditemukan temuan high atau medium pada slice 4. Saya memeriksa implementasi reservasi, opsi item, posting lifecycle, fixture LEGACY, serta test terkait.

Findings:
- None.

Coverage: transfer-item.shared.ts; transfer.item-draft.service.test.ts; transfer.draft.service.test.ts; fixtures/transfer.ts; dokumen transfer/item-stock yang disebut task; aturan D03, D09, D12–D14, S01, S05, S10, S11, S13, S22, S26, T02, T07–T09; skenario idempotency, race, dan N+1.
Limitations: Tidak menjalankan test/gate sesuai instruksi; tidak meninjau endpoint dan controller di luar klaim yang bergantung pada helper slice ini.
## Reply slice 5

Verdict: APPROVED
Summary: [Certain] Saya memeriksa service transfer, lifecycle tests, posting tests, konteks aturan, dan alur create/edit/reduce/cancel/send pada commit yang diminta. Tidak ditemukan temuan high atau medium; alur reservasi tetap transaksional, replay diperiksa sebelum efek, serta kuantitas dan scope line divalidasi.

Findings:
- Tidak ada.

Coverage: apps/api/src/modules/application/warehouse/transfer/transfer.service.ts; apps/api/src/test/warehouse/transfer/transfer.item-lifecycle.service.test.ts; apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts; aturan backend D09, D12–D14, S11, S26, T01, T07–T09; ketentuan hand-off (a), (f), (h), (i); kontrak BR50–BR54 dan N3.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Review berfokus pada file slice ini; endpoint route dan perilaku ledger diperiksa sebatas callsite yang menentukan klaim.
## Reply slice 6

Verdict: APPROVED
Summary: [Certain] Saya memeriksa perubahan route, controller, dan test pada commit yang ditentukan terhadap keputusan ARC dan security evidence. Tidak ada finding high atau medium pada slice ini.

Findings:
- Tidak ada.

Coverage: transfer.controller.ts; transfer.route.ts; transfer.reduction.service.test.ts; transfer.routes.test.ts; forbid-act-as.routes.test.ts; route permission, forbidActAs order, body limit placement, reduction activity logging and sanitization, replay behavior, legacy rejection, validation, scope, and listed integrity scenarios; AGENTS.md, docs/product-context.md, backend rules and review checklists, testing policy, target module docs and plan rows, and security evidence.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Review dibatasi pada file slice ini dan keterkaitan yang dibuktikan oleh service tests serta security evidence; implementasi service yang tidak termasuk slice tidak diaudit ulang.
## Reply slice 7

Verdict: APPROVED
Summary: [Certain] Saya meninjau perubahan pada helper transfer, langkah berikutnya, serta tiga suite tes yang ditugaskan. Tidak ditemukan temuan high atau medium; aturan no SUBMIT untuk ITEM tanpa reservasi konsisten antara detail dan filter my_tasks.

Findings:
- None

Coverage: transfer.shared.ts dan transfer-next-steps.shared.ts secara penuh; transfer.legacy.service.test.ts, transfer.my-tasks.service.test.ts, dan transfer.my-tasks.routes.test.ts; rules backend-dev-flow; testing policy; plan tugas BE T7–T14; perilaku next steps, A30, dan my_tasks S7c1.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa file target lain di luar slice ini atau menguji perilaku terhadap database runtime.
## Reply slice 8

Verdict: APPROVED
Summary: [Certain] I reviewed the four slice test files at 5efb65678 and checked the required module documentation, plan, backend rules, testing policy, and review checklists. The tests cover route scope with 401/403 cases, controlled balance and transfer races, same-key replay behavior, route invalidation, and LEGACY fixture use; I found no open high or medium finding.

Findings:
- None.

Coverage: apps/api/src/test/warehouse/transfer/transfer.item-race.test.ts, transfer.scope.service.test.ts, transfer.scope.routes.test.ts, transfer.route-check.service.test.ts; rules S11, T07, D09, D12–D14, A30, scope and 401/403 coverage; relevant item-stock and transfer docs, ADR 0025, plan T7–T14/N1–N5.
Limitations: I did not run tests or gates as instructed; implementation files outside this slice were not independently reviewed.
## Reply slice 9

Verdict: REVISE
Summary: [Likely] Found a concurrency gap in the item Trash guard: the transfer flow does not use the item lock before creating an ITEM transfer line, so both operations can commit.

Findings:
- id: B9-F1
  severity: high
  rule: D14
  path: apps/api/src/modules/application/item/shared/item-trash.shared.ts:43
  evidence: Scenario: Trash locks the item, runs the guard and sees no transfer; concurrently create locks warehouses, then waits for  per transfer/flow.md. If Trash commits first, create's read may still see the live item under READ COMMITTED and then insert a transfer line afterward, leaving an active transfer naming an item in Trash. In the reverse ordering the guard prevents Trash.
  fix: In the transfer create path, re-check item  after obtaining the item lock and before inserting the transfer; ensure it shares the same item lock order as this guard.

Coverage: Reviewed all five assigned source/test files in full; checked S7c1 delete strategy in item-stock data.md, item lock order in transfer flow.md, plan BE tasks, backend rule catalog, testing policy, and auth/security review procedures. No routes or wire schemas changed in this slice; warehouse service change limits type-change guard to LEGACY transfers.
Limitations: Did not run tests or gates as instructed. Did not independently inspect every non-slice S7c1 call path beyond the item lock order needed to assess D14.
## Reply slice 10

Verdict: APPROVED
Summary: [Certain] Slice 10 memenuhi constraint reserved_qty <= requested_qty dan mempertahankan pengujian legacy melalui fixture yang sesuai. Tidak ada temuan high atau medium.

Findings:
- Tidak ada temuan.

Coverage: AGENTS.md; docs/product-context.md; docs/conventions/testing-policy.md; backend-dev-flow rules; backend-code-review, backend-security-review, backend-auth checklists; seluruh file slice pada 5efb65678; rencana T7–T14; skenario constraint INSERT/UPDATE, fixture LEGACY, serta git diff --check. Idempotency, race, dan N+1 dinilai tidak tersentuh oleh perubahan slice ini; tidak ada endpoint atau query produksi yang berubah.
Limitations: Tidak menjalankan test atau gate sesuai instruksi review. Tidak menilai ulang implementasi produksi di slice lain; checkout hanya menampilkan perubahan slice ini.