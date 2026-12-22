# Item S12f — CODE review be r1

- Reviewed SHA: `0994cb609` (branch `feature/item-s12f-full-history-be`), base `f292b27bc` (the be-only diff of `apps/api`, 66 files).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, detached review worktree, `git status --short` empty after each run.
- Slices: ma (stock opname code), mb (transfer, warehouse, integration code), s (item-migration script), ta (script tests), tb (stock opname tests), tc (other tests).
- Dispositions (orchestrator read the code for each):
  - Bma1 (high) rejected: approve uses `assertCanApprove` (the PIC may approve with the key, BR60) and return uses `assertApprover` (the PIC is refused), `decision.service.ts:31-42` and `:98`.
  - Bs1 (high) rejected: the document line hash source is the value stored before the conversion (`history.opname_line_hash`, `history.transfer_line_hash`, `stage-history.ts:103-104`), compared at `:259-260`.
  - Bta1, Bta2 (medium) rejected: `history_movement_hash` and `history_snapshot_hash` compare every row by identity and content (type, quantities, condition), so a lost field fails the run; no BR names zero or negative snapshots.
  - Bta3 (medium) accepted: no test of `HISTORY_QTY_FRACTIONAL` on a transfer line.
  - Btb1 (medium) rejected: the route matrix asserts 401 and 403 for `/pic-options` (`stock-opname.routes.test.ts:97`, `:116-120`).
  - Btc1 (medium) rejected: after BR32 no LEGACY document exists; BR34 removes the LEGACY readers.
  - Orchestrator addition (L107): AC54, AC65, and the fractional condition-document test passed on their first run; each needs a break-restore failing run.
- Result: **REVISE** → fix dispatch (hand-off H2 in the plan).

## Slice ma

Verdict: REVISE  
Summary: [Certain] PIC rename hilangkan pengecualian BR60 dari `return`: `assertApprover` tetap menolak PIC untuk approve dan return. [Certain] Semua rentang diff sudah dibaca; beberapa file desain dan rule belum diperiksa karena perintah yang diizinkan hanya mencakup diff dan konteks kode.  
Findings:
- id: Bma1
  severity: high
  rule: BR60
  path: `apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:31`
  evidence: `assertApprover` menolak `authority.id === opname.pic_account_id`; fungsi ini dipakai keputusan “Kembalikan”. Sebelumnya BR60 mengizinkan PIC approve dengan permission, tetapi return tetap menolak PIC. Implementasi kini menolak PIC untuk keduanya.
  fix: Pisahkan validasi approve dan return. Izinkan PIC dengan `warehouse:opname:approve` hanya untuk approve; tetap larang PIC melakukan return.
Coverage: `be-ma.diff` baris 1–813 (seluruh rentang diminta). Tidak membaca file konteks tambahan.  
Limitations: Tidak memeriksa `.agents/skills/backend-dev-flow/references/rules.md`, design docs, ADR, atau sumber file karena instruksi hanya mengizinkan `cat`, `sed -n`, `grep`, `rg`, `ls`, `wc`; seluruh perintah diff yang diminta sudah dijalankan.

## Slice mb

Verdict: APPROVED
Summary: [Certain] Diff matches AC67 role values and moves history checks to `item_stock_history_movements`. LEGACY transfer branches removed; no concrete defect found in reviewed hunks.
Findings:
Coverage: `be-mb.diff` lines 1–537, read using requested sed ranges; no contextual files read.
Limitations: Did not inspect referenced rule, design, ADR, or surrounding files. Could not verify runtime behavior, tests, or commit contents independently; review restricted to supplied diff and read-only commands.

## Slice s

Verdict: REVISE
Summary: Diff ranges 1–818 dibaca lengkap. Hash control totals punya celah verifikasi: opname dan transfer source hash dihitung setelah konversi, sehingga tidak membuktikan isi awal.
Findings:
- id: Bs1
  severity: high
  rule: BR35, AB8
  path: apps/api/scripts/item-migration/stage-history.ts:748
  evidence: `history.opname_line_hash` dan `history.transfer_line_hash` dihitung di `readBefore`, tetapi source totals memanggil `hashLines(tx, opnameLegacyLines(itemMap))` dan `hashLines(tx, transferLegacyLines(itemMap))` setelah `convertDocuments` mengubah baris menjadi `ITEM`. Kedua query hanya memilih baris `LEGACY`, hasilnya hash kosong; target hash tetap berisi baris `ITEM`. Maka semua run dengan baris dokumen LEGACY gagal control total.
  fix: Bandingkan hash tersimpan `history.opname_line_hash` dan `history.transfer_line_hash` dengan hash target `ITEM`.
Coverage: `wc -l`; `sed -n 1,100p`, `101,200p`, `201,300p`, `301,400p`, `401,500p`, `501,600p`, `601,700p`, `701,800p`, `801,818p` pada `/private/tmp/claude-501/s/282683079579/scratchpad/s12f/be-s.diff`. File lain belum dibaca.
Limitations: File aturan, desain, migrasi, dan konteks kode tidak dibaca; penilaian dibatasi pada diff.

## Slice ta

Verdict: REVISE  
Summary: [Certain] Slice tests cover major T8 history migration behavior with real legacy rows. Missing explicit tests for several named ACs and blockers means test coverage does not meet requested check.  
Findings:
- id: Bta1
  severity: medium
  rule: -
  path: apps/api/src/test/scripts/item-migration/apply-history.test.ts:41
  evidence: AC48 checks one legacy `OUT` movement, but no test asserts a legacy correction movement preserves source and target fields beyond correction links.
  fix: Add movement conversion assertions for correction type and its signed quantity semantics, per BR30.
- id: Bta2
  severity: medium
  rule: -
  path: apps/api/src/test/scripts/item-migration/apply-history.test.ts:95
  evidence: AC50 snapshots cover warehouse FG/RM rows and outlet ID, but do not test snapshot condition preservation or zero/negative snapshot handling.
  fix: Add tests for required snapshot edge cases from AC50/BR31.
- id: Bta3
  severity: medium
  rule: -
  path: apps/api/src/test/scripts/item-migration/history-blockers.test.ts:68
  evidence: Blocker fixtures cover line collision, fractional quantity, unknown location, transfer condition, and condition-document checks. No test creates a transfer line with a fractional quantity, despite shared `HISTORY_QTY_FRACTIONAL` blocker.
  fix: Add real legacy transfer fixture that must trigger `HISTORY_QTY_FRACTIONAL`.
Coverage: Read `be-ta.diff` via `wc -l`, then `sed -n` ranges 1–100, 101–200, 201–300, 301–400, 401–500, 501–600, 601–700, 701–800. Range 801–815 not read: tool-call limit interrupted review. No worktree files read.  
Limitations: Could not inspect requested final range, referenced rules/design/ADR, or surrounding source. No tests run; review limited to visible diff.

## Slice tb

Verdict: REVISE  
Summary: [Certain] AC59 test checks 200, 401, and legacy-route 404. It omits 403 for missing `warehouse:opname:read` permission. Full diff reviewed; no tests run.

Findings:
- id: Btb1
  severity: medium
  rule: T02
  path: apps/api/src/test/warehouse/stock-opname/stock-opname.routes.test.ts:97
  evidence: AC59 `/pic-options` coverage checks success and legacy `/pj-options` 404, but no request without `PERM.read`; existing 401/403 matrix only covers `/pic-options` without a token.
  fix: Add `/pic-options` request with valid token lacking `PERM.read`; assert 403.

Coverage: `be-tb.diff` lines 1–100, 101–200, 201–300, 301–400, 401–500, 501–600, 601–700, 701–800, 801–900, 901–1000, 1001–1072. Also read root `AGENTS.md` supplied in prompt.  
Limitations: Did not read named rules, design, or ADR files; did not inspect surrounding source or run tests. Review limited to requested diff and explicit checks.

## Slice tc

Verdict: REVISE
Summary: [Certain] TC slice adds AC55, AC56, and AC65 coverage. Warehouse opname tests remove LEGACY cases without reason, weakening existing guards before frozen-table cleanup.
Findings:
- id: Btc1
  severity: medium
  rule: -
  path: apps/api/src/test/warehouse/warehouse-opname-guards.test.ts:43
  evidence: Removes test for active LEGACY opname visibility, LEGACY type-change refusal, and LEGACY header trash refusal; no replacement or rationale in diff.
  fix: Keep LEGACY cases or document approved reason and replacement coverage.
Coverage: `wc -l`; sed ranges 1–100, 101–200, 201–300, 301–400, 401–500, 501–600, 601–700, 701–705 of `be-tc.diff`. No surrounding worktree files read.
Limitations: Rules, design, ADR, and source context not checked. No tests run. Frozen-table allowlist, FK cleanup, and migration edits assessed from diff only.

