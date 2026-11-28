# Review: large-data benchmark phase 2, CODE (whole branch), round 1

- Reviewed commit: `7b9ec5762` (base `78446c4c7`)
- Reviewer: Codex CLI via Orca worker (`codex`), model `gpt-6-luna`, effort `medium`
- Dispatches: slice A `ctx_f6cd8ac7c662` (harness source), slice B `ctx_f2ededbf6fb9` (tests, docs, skills); run `run_ce083a57cb53`

## Slice A reply

Verdict: BLOCKED
Summary: [Certain] HEAD matches the required commit; the review is incomplete.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/benchmark/
  evidence: Full review not completed; no defect evidence established.
  fix: Re-dispatch review.

Coverage: AGENTS.md and partial excerpts.
Limitations: Most required files and dependencies not reviewed; no tests run.

## Slice B reply

Verdict: REVISE
Summary: Identified a mismatch between the plan acceptance criteria and the report evidence. Some test coverage claims require follow-up against the task mappings.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/benchmarks/2026-11-28-phase-2/2026-11-28-large-data.md: Integrity and boundary checks
  evidence: The report states AC5 rekap page 501 returns 400, matching plan AC5, but another AC6-window reports page 501 returns 422; plan Discovery mappings and harness assertion mismatch are unresolved from this slice review.
  fix: Align test/report labels and status expectations with the plan AC5/AC6 criteria.

Coverage: AGENTS.md, plan discovery and rows, listed tests/docs/security evidence and generated report skimmed; diff requested files inspected incompletely due output limits.
Limitations: Could not complete all full-file and diff inspection within this turn; no tests or gates run.


## Slice A1 reply (cli re-run: harness fixtures, imports, storage, transport)

Verdict: REVISE
Summary: The outlet upload integrity check can pass after the stored rows differ from the generated source rows. It verifies row count and that the execute and grid revisions match the stored file’s hash, but never compares that file’s contents with the source.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/scripts/benchmark/imports.ts:241
  evidence: The check reads the stored file, then only verifies `storedRows === file.entries` and `sha === timing.revision === grid.data?.revision` at lines 242–247. If upload processing changes a quantity but preserves the row count, the hash is computed from the changed file and all three checks can still pass. The benchmark can therefore report integrity success despite not storing the generated source rows, contrary to AC9.
  fix: Compare the parsed stored rows with the generated source rows, including their keys and quantities, before marking the check successful.

Coverage: Read AGENTS.md; the plan’s Discovery, Tasks, Notes, acceptance criteria, and abuse cases; all 583 lines of A1.diff; backend review rules and testing policy; and the relevant fixture, import, outlet storage, worker, queue, guard, transport, runner, server, and import test files. Considered idempotency, race, and N+1 scenarios.
Limitations: Did not run tests or gates, as requested. Reviewed only slice A1 and its relevant context.

## Slice A2 reply (cli re-run: runner, report, index, flows)

Verdict: REVISE  
Summary: [Certain] Satu kasus yang dipilih lewat `--cases outlet-grid` tidak menyiapkan file yang dibutuhkan grid, sehingga hasilnya mengukur respons kosong. Perbaiki pemilihan kasus agar upload menjadi prasyarat atau jalankan upload saat kasus grid dipilih.

Findings:
- id: F1
  severity: medium
  rule: ADR 0020 §3, §7
  path: apps/api/scripts/benchmark/runner.ts:405
  evidence: `selectImports(only)` hanya memilih import yang disebut langsung. Untuk `--cases outlet-grid`, `imports` kosong; direktori storage baru juga diwajibkan di baris 407. Endpoint grid mengembalikan baris kosong jika file periodenya tidak ada (`apps/api/src/modules/application/outlet/view/view.service.ts:9-10`). ADR 0020 §2 menyatakan kasus `outlet-grid` berjalan setelah upload §3.
  fix: Saat `outlet-grid` dipilih, jalankan `outlet-upload` sebagai setup sebelum pengukuran grid, atau tolak kombinasi itu dengan pesan jelas dan dokumentasikan cara memilih kedua kasus.

Coverage: AGENTS.md; plan Discovery, Tasks, Notes N1–N6; seluruh `/tmp/ldb-phase-2/cli/A2.diff`; backend rule index, `rules/testing.md`, testing policy, dan backend-code-review checklist; seluruh `runner.ts`, `report.ts`, `index.ts`, `flows.ts`; konteks ADR 0020 dan perilaku outlet grid. Ditinjau juga alur idempotensi, posting paralel, serta pengukuran list/detail untuk N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Mengandalkan bukti hasil tes, typecheck, dan security scan yang disediakan penulis.

## Slice B1 reply (cli re-run: tests)

Verdict: APPROVED
Summary: [Certain] Tes mencakup perilaku AC dan AB yang ditetapkan untuk B1. Ada satu temuan rendah: tes AC3 membandingkan total kuantitas, bukan frekuensi pasangan item-channel.

Findings:
- id: F1
  severity: low
  rule: T06
  path: apps/api/src/test/scripts/benchmark-fixtures.test.ts:213
  evidence: `topPairs()` memilih pasangan teratas dengan `sum(i.qty)`. AC3 meminta frekuensi `(fg_id, channel_id)`. Perubahan distribusi jumlah baris yang mempertahankan total kuantitas bisa lolos dari assertion ini.
  fix: Gunakan `count(*)` untuk menentukan frekuensi dan urutan top-10 pasangan.

Coverage: AGENTS.md; plan bagian Discovery, Tasks, Notes, Business rules, Acceptance criteria, Abuse cases, dan Ledger; seluruh 736 baris diff B1; testing policy; rule index dan detail testing; konteks fixture, import, storage, runner, serta tes terkait AC3, AC5, AC7–AC9, AC13, dan AB1–AB4.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang seluruh sumber di luar konteks yang diperlukan untuk menilai cakupan tes B1; bukti hasil tes dan gate berasal dari laporan penulis.

## Slice B2 reply (cli re-run: docs, skills, ADR, security evidence)

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan terbuka. Opsi playbook cocok dengan `index.ts`, ambang cocok dengan `report.ts`, dan angka investigasi FG stock cocok dengan tabel yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md; plan sections Discovery, Tasks, Notes, Acceptance Criteria, dan Ledger; seluruh `B2.diff` (378 baris); backend-dev-flow rules dan rules/testing.md; backend-code-review checklist; testing policy; `index.ts`; `report.ts`; bagian Thresholds, FG stock investigation, Notes on run r6, serta tabel FG stock yang dirujuk di laporan benchmark.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa slice kode lain di luar konteks yang diperlukan untuk meninjau dokumen B2.

## Transport change

The Orca re-run of four smaller slices (dispatches `ctx_7abd2229cc22`, `ctx_d09a0d634d42`,
`ctx_1636688d31f9`, `ctx_7284fde714a5`) again stopped without reading the files: A1 and B2 answered
BLOCKED, A2 failed after one command and a follow-up (`ctx_95026d644521`, stopped), B1 ended without
`worker_done` (stopped). The same model and effort then ran through the `cli` reviewer row
(`codex exec -s read-only -C <review worktree> -m gpt-6-luna -c model_reasoning_effort=medium`) on
saved diffs in `/tmp/ldb-phase-2/cli/`, and every slice finished. The `cli` row is the tested
read-only sandbox (`orchestrator/references/transports.md`, probe 2026-11-25).

## Dispositions

- Slice A: unread (L004). Author-side cause: a slice of 10 files with three long ones (`runner.ts`,
  `report.ts`, the plan) is too large for effort `medium`. Re-run as smaller slices at the same
  commit; this attempt does not count as a review round.
- Slice B F1: rejected. The two checks cover two routes with two validation statuses, and both
  match the code and the plan. `AC6-window` is the phase 1 check of the activity log list, whose
  route validates the query with the default status 422
  (`apps/api/src/modules/application/activity-log/activity-log.route.ts:20`; phase 1 plan AC6).
  `AC5-rekap-window` is the phase 2 check of the FG issuance rekap, whose route validates with
  status 400 (`apps/api/src/modules/application/inventory/issuance/fg/issuance.route.ts:66`; plan
  AC5). Slice B coverage is partial by its own statement: re-run as smaller slices.

- cli A1 F1 (medium): accepted. `outletMismatches` compares every stored row with the source
  (key and quantity) and counts missing source rows; the AC9 check now needs 0 mismatches. Tests:
  `outlet content check (review r1 A1 F1)` (3 cases, RED: export missing) and the AC9 test asserts
  `mismatches 0`.
- cli A2 F1 (medium): accepted. `selectImports` selects the outlet upload when `--cases` names the
  outlet grid, so the grid never measures an empty period. Test: `review r1 A2 F1` in
  `benchmark-transport.test.ts` (RED: returned `[]`).
- cli B1 F1 (low): accepted. `topPairs` orders by the pair frequency `count(*)`, then the quantity
  sum. Test-only change.
- cli B2: no finding.
- The A1 fix changes a harness check, so T12 reruns before round 2 (plan N4).

## Candidate lessons

- Confirmed: on the Orca transport, a gpt-6-luna reviewer at effort medium stopped before it read
  the files of a long CODE slice (six attempts). The `cli` row with saved diffs finished every
  slice. Lesson recorded with this fix commit.
