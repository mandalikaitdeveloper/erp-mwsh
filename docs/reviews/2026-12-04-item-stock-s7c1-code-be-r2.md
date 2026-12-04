# CODE review be r2 (delta after the QA stop) — item stock S7c1

Reviewed commit: d484f8b5b (feature/item-stock-s7c-v2-be; delta b91d21b0c..d484f8b5b -- apps/api packages: T29, T31, QA white box tests)
Reviewer: Codex CLI via Orca, gpt-6-luna, effort high; 5 slices; detached worktree item-stock-s7c-v2-review-be; git status clean after
Author: Claude Code (claude-sonnet-5-5)
Verdict: APPROVED as a round after dispositions (slices 1, 4 APPROVED; 2, 3, 5 REVISE on docs and one low test gap; no code high or medium)

## Dispositions

- BR2-S1-F1 low (name lookup per kept partner in the error text, warehouse.service.ts:427) → ACCEPTED, low batch.
- BR2-S2-F1 medium (api.md:83 sortBy list without group) → ACCEPTED, fixed by ARC in the docs commit after this record.
- BR2-S2-F2 medium (ui.md:420 tab default sku) → ACCEPTED, fixed by ARC in the same docs commit.
- BR2-S3-F1 low (api.md Row order status planned) → ACCEPTED, fixed in the same docs commit.
- BR2-S5-F1 low (no-expiry test matches queue names only and runs two processors) → ACCEPTED, low batch: assert the registered repeatable jobs from src/worker.ts and run each against the aged fixture.

Also recorded: CODE fe r3 (Opus, b84995629, T30 and T33) APPROVED with R3-F1 low (stock-state.test.ts:262 formatting); fe-qa-r1 QF-F1 low (assert query args) still open; both go to the fe low batch.

## Reply slice 1

Verdict: APPROVED
Summary: [Certain] Review of T29 supply behavior found no high or medium findings; the type-match removal follows decision l. I checked D04/D05/D09/D12–D14 and the associated test changes.

Findings:
- id: BR2-S1-F1
  severity: low
  rule: D09
  path: apps/api/src/modules/application/warehouse/warehouse.service.ts:427
  evidence: The error message helper performs an in-memory scan for each kept partner after the single batched query.
  fix: Build a map from the extra rows once, then resolve names by map lookup.

Coverage: warehouse.service.ts, warehouse.supply.service.test.ts, warehouse.supply.routes.test.ts, transfer.item-draft.service.test.ts; rules D04, D05, D09, D12–D14, H06, and testing policy.
Limitations: Did not run tests or gates, per instruction; reviewed only the supplied slice and decision text.
## Reply slice 2

Verdict: REVISE
Summary: [Certain] Skema shared menambahkan  sebagai sort key dan default dengan whitelist yang jelas. Dokumentasi API dan UI masih memiliki aturan sort lama, sehingga kontrak yang dibaca implementer tidak konsisten.

Findings:
- id: BR2-S2-F1
  severity: medium
  rule: H06
  path: docs/modules/warehouse/item-stock/api.md:83
  evidence: Request rules menyebut sortBy hanya , ,  dan tidak mendokumentasikan  atau default barunya; baris Row order pada 419 menambahkan , sehingga dua bagian kontrak API bertentangan.
  fix: Perbarui daftar sortBy dan default pada Request rules agar mencakup  serta menunjuk aturan Row order.
- id: BR2-S2-F2
  severity: medium
  rule: H06
  path: docs/modules/warehouse/item-stock/ui.md:420
  evidence: Bagian ,  masih menyatakan , , padahal schema tab sekarang default ke .
  fix: Ubah default yang terdokumentasi menjadi , .

Coverage: Menelaah diff /tmp/item-stock-s7c-v2/review/be-r2/s2.diff, stock.schema.ts, tab.schema.ts, kedua file test, referensi keputusan k pada docs/plans/2026-12-04-item-stock-s7c1.md, aturan D05, D09, D12–D14, H06, dan testing policy.
Limitations: Slice ini hanya mengubah shared schemas dan tesnya. Saya tidak memeriksa implementasi service/SQL untuk pengurutan, jumlah statement, locks, atau race behavior; tes/gate tidak dijalankan sesuai instruksi.
## Reply slice 3

Verdict: REVISE
Summary: [Certain] The row-order SQL uses fixed tagged fragments and keeps query counts bounded; no D05, D09, lock, or race defect appeared in this slice. [Certain] The API documentation still describes the old sort whitelist and labels the implemented contract as planned.

Findings:
- id: BR2-S3-F1
  severity: low
  rule: H06
  path: docs/modules/warehouse/item-stock/api.md:83
  evidence: The list contract enumerates only , , and ; line 419 says  is not implemented and planned, while the shared schemas now accept  by default.
  fix: Update the API list and row-order sections to document  and its default as implemented, including the tab and summary sort keys.

Coverage: Reviewed stock-read.shared.ts, stock.service.ts, stock.group-order.test.ts, stock.fixture.ts, forecast.read.shared.ts, tab sort integration, shared stock/tab schemas, relevant Prisma models, API/UI decision text, D05, D09, H06, and testing policy. Did not run tests or gates as instructed.

Limitations: Could not validate runtime SQL behavior or execute the required RED/GREEN and mutation evidence; this was a read-only review.
## Reply slice 4

Verdict: APPROVED
Summary: [Certain] Reviewed the tab sort implementation and the two changed report tests against the requested rules and decision k. The changes use fixed tagged SQL fragments, retain bounded statement counts, and include group-order tests for the tab and reports.

Findings:
- None.

Coverage: apps/api/src/modules/application/warehouse/item-stock/tab/tab.service.ts; apps/api/src/test/warehouse/item-stock/stock.report.test.ts; apps/api/src/test/warehouse/item-stock/stock.report.cost.test.ts; supporting shared sort fragment, schema contract, group-order tests, plan decision k; D05, D09, D12–D14, H06, testing policy.
Limitations: Reviewed diff only; did not run tests or gates as instructed. Reviewed stage slice 4 only, not other files in this commit.
## Reply slice 5

Verdict: REVISE
Summary: [Certain] The changed transfer helpers preserve the stated Warehouse → item → balance locking sequence, and the Send/Cancel tests observe the transaction’s raw lock statements. The expiry coverage has a gap: checking queue-name substrings does not establish that no expiry processor exists, and the integration test invokes only two processors directly.

Findings:
- id: BR2-S5-F1
  severity: low
  rule: T01
  path: apps/api/src/test/warehouse/transfer/transfer.item-invariants.test.ts:45
  evidence: The test only asserts that queue names do not contain “reservation” or “expire”; a reservation-expiry processor can use an arbitrary queue name. The aged-draft test then invokes only  and  at lines 69–70, so another registered repeatable processor that releases reservations would not be exercised.
  fix: Assert the relevant worker registrations/processors or use a repository-wide structural check for reservation-release behavior, and exercise each applicable repeatable job against the aged fixture.

Coverage: Read the four assigned diff files; checked D04 tagged SQL and sort whitelist relevance, D09 query loops in changed helpers, D12–D14 transaction/lock behavior, H06 scope, T01/T04/T07 concerns, and decisions (k) and (l) in the plan. No changed wire contract or dynamic sort code appears in this slice.
Limitations: Did not run tests or gates, as instructed. Did not inspect unrelated files beyond the required plan decisions and focused rule catalog.
