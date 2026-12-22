# Item S12f — CODE review fe r1

- Reviewed SHA: `e0446c18a` (branch `feature/item-s12f-full-history-fe`), base `54860dd38`.
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, detached review worktree, `git status --short` empty after each run.
- Slices: a (production code, 14 files), b (tests), c (tail of the test diff that b could not read).
- Dispositions: Fb1 and Fc1 (low, same indentation) accepted. Fc2 (medium, FT02) accepted: replace the deleted LEGACY tests with one negative assertion per screen (transfer list, detail, form, opname list) that no "Stok lama" pill or legacy edit guard renders.
- Result: **REVISE** → fix dispatch to the fe track.

## Slice a

Verdict: APPROVED
Summary: [Certain] Rename pada kode produksi yang ditinjau konsisten. Tidak terlihat cabang `LEGACY` atau perubahan teks label Indonesia.
Findings:
Coverage: `fe-feat.diff` baris 1–524; `apps/web/src/features/warehouse` hasil `rg`; `next-step.labels.ts` baris 40–80.
Limitations: Tidak bisa cek runtime atau gate. Tidak membaca rule, design, atau plan yang dirujuk; perintah dibatasi pada daftar baca saja.

## Slice b

Verdict: REVISE  
Summary: Test changes mostly preserve behavior and assert renamed contract. Two edited transfer tests lost indentation; no behavior gap confirmed from this slice.  
Findings:
- id: Fb1
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx
  evidence: Lines changed around 265 and 286 show `renderPage();` at column 1 while surrounding statements are indented.
  fix: Restore two-space indentation for both calls.
Coverage: `fe-test.diff` lines 1–700; stock opname, next-step labels, service, hooks, plan dialog, and transfer test changes.  
Limitations: Lines 701–760 not read; requested range ended at 760, but command output for 561–700 was truncated. Cannot fully verify all changed tests, exact service call list, LEGACY coverage, or mock quality.

## Slice c

Verdict: REVISE  
Summary: [Certain] Contract assertions and Indonesian labels are present. Two `renderPage()` calls lost indentation; legacy test removals have no replacements visible in reviewed diff.

Findings:
- id: Fc1
  severity: low
  rule: -
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:268
  evidence: Changed `renderPage();` is unindented in two test bodies (diff lines 268 and 289).
  fix: Restore two-space indentation.
- id: Fc2
  severity: medium
  rule: FT02
  path: apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx:-
  evidence: Diff deletes legacy-transfer editing and “Stok lama” tests. Related legacy-list test in `transfer-list.test.tsx` and legacy-edit test in `transfer-form-screen.test.tsx` are also deleted without replacement in reviewed tail. T14 removes legacy cases, but these tests checked behavior explicitly.
  fix: Preserve coverage for supported item-only behavior and verify removed legacy UI behavior is no longer reachable where relevant.

Coverage: `fe-test.diff` lines 555–760; `stock-opname.service.test.ts` matches for `pic-options` and `pic_account_id`; warehouse test matches for PJ and Kepala Gudang labels.

Limitations: [Certain] `sed` output for lines 621–690 was truncated by tool output limit. Did not inspect referenced rules, design, plan, full changed test files, or run tests; user restricted commands and review scope.

