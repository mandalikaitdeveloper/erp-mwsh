# CODE review: purchase draft flexibility, track integration-fe

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks FE integration items (ledger decisions contract and Batal))
- Branch: `feature/purchase-draft-flexibility-int-fe`, base `fbc5f844db`
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `f23dc8bcb8` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `80c7fdba69` | if1-s1 | REVISE | if1-s1-F1 low: a merge test clicked Batal behind an open dialog |
| 2 | `f23dc8bcb8` | if2-s1 (delta) | APPROVED | – |

The FE integration (worktree branch `feature/purchase-draft-flexibility-int-fe`, base `fbc5f844db`) adds `draft-action/blocker-rows.ts` as the one reader of the ARC details keys and the shared Batal in the footer. if1-s1-F1 was fixed in `f23dc8bcb8` with a reachable lost-answer flow.

## Reviewer output (verbatim)

### if1-s1

```text
Verdict: REVISE
Summary: **[Certain]** Shared blocker rows and Batal behavior match the documented details and dirty-state rules. One merge test exercises a page button behind an open modal, so it does not verify behavior a user can reach.

Findings:
- id: if1-s1-F1
  severity: low
  rule: FQ08
  path: apps/web/src/test/purchase/po/merge/merge-page.test.tsx:622
  evidence: The test clicks the page’s Batal with `{ hidden: true }` while the merge confirmation dialog remains open. This bypasses modal interaction and tests an unreachable UI state; the later assertion does not prove the user can cancel from that state.
  fix: Test the open confirmation dialog’s actual uncertain-state close flow, or remove this page-Batal case if the modal makes it inaccessible.

Coverage: Read all 700 diff lines in four chunks, the changed files and relevant PO tests, the blocker details table and action-page UI sections, and the frontend rules and design references for Batal, DS-B01, DS-M07, and DS-N01–N04.
Limitations: Did not run tests or inspect `.design-board`, as instructed.
```

### if2-s1

```text
Verdict: APPROVED  
Summary: **[Certain]** Tes kini mengikuti alur yang dapat dicapai: menutup dialog konfirmasi, membatalkan pertanyaan penutupan, lalu mengirim ulang permintaan yang sama. Assertion untuk cabang uncertain tetap bermakna; footer Batal diuji terpisah.

Findings:
- None

Earlier findings: [if1-s1-F1: closed — tes tidak lagi mengklik Batal yang tersembunyi di balik dialog; tes menggunakan Tutup yang tersedia dan memverifikasi Batal mempertahankan key serta body permintaan]
```
