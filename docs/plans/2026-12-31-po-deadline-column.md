# Plan: PO process deadline as its own column (Fiori object status)

Date: 2026-12-31 · Branch: `feature/po-deadline-column` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: PR #1243 put the process deadline inside the identifier column ("Nomor / Draf") as a bold red line with an icon
  and a repeated label. On a list of overdue drafts every row wraps to three lines and reads as an alarm (user screenshot
  and correction, 2026-12-31: "Asal banget kalo naroh").
- Expected result:
  - Table: a column "Batas Ordered" after "Tanggal PO", only on the tabs Draft, Waiting Approval, and Revision. The cell
    shows the date in normal text. Below it, an object status (text only, no icon, not bold): "Lewat 7 hari" in the
    negative color, "Sisa 2 hari" or "Hari ini" in the critical color, nothing when more than 2 days are left.
  - The identifier column shows only the identifier and the existing row state.
  - Mobile card: one row "Batas Ordered 24/12/2026" with the object status at its right end; no icon, no wrap at 360 px.
  - Detail: the fact "Batas Ordered" shows the date as the other facts; the object status sits below it.
- Non-goals: the deadline rule (created_at + 7 Asia/Jakarta days, DRAFT and PENDING_APPROVAL only, display only) does not
  change. No sort or filter by deadline. No contract change.

## Design

SAP Fiori sources: Object Display Components → Object Status ("semantically colored text-only option on its own"; an
icon only when well understood; no blue information state); Responsive Table content formatting cheat sheet (object
identifier for the key, object status for status, one value type per column); `sap-fiori` `ai-defaults.md` (no strong
semantic color in every row). Repo rules: DS-G02 (identifier first), DS-G03 (dates stay left like "Tanggal PO" in this
table), DS-C08 (semantic color only for meaning, with text). The status text "Batas hari ini" becomes "Hari ini": the
column header carries the meaning.

1. `po-process-deadline.tsx`: replace `PoProcessDeadline` with `PoProcessDeadlineCell` (date + status, table and detail)
   and `PoProcessDeadlineStatus` (status text only). Status classes: `text-destructive` (overdue), `text-warning` (soon),
   `font-medium`, `text-xs`.
2. `po-process-deadline.ts`: suffix "Batas hari ini" → "Hari ini"; the rule stays.
3. `po-list-table.tsx`: remove the part from the identifier cell; add the column behind a new `showDeadline` prop
   (same pattern as `showEstimate`). `po-infinite-lists.tsx` sets `showDeadline` for `tab` draft, waiting_approval, revision.
4. `po-list-card.tsx`: one flex row (label + date left, status right).
5. `po-detail-summary.tsx`: the fact value is the date; the status goes below it.
6. Tests: update the T1 text test and the T2 UI test; add assertions that the identifier cell has no deadline text and
   that the Ordered tab has no "Batas Ordered" column.
7. `docs/modules/purchase/draft-po-management/ui.md`: change the design decision and the Elements rows.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/po/po-process-deadline.ts`, `components/po-process-deadline.tsx`, `po-list-table.tsx`, `po-infinite-lists.tsx`, `po-list-card.tsx`, `po-detail-summary.tsx`; tests `apps/web/src/test/purchase/po/po-process-deadline.test.ts`, `components/po-process-deadline.test.tsx` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` (fails first) | – |
| T2 | docs | FE (orchestrator) | docs | `docs/modules/purchase/draft-po-management/ui.md` | `module-documentation` | `git diff --stat` shows the doc rows | T1 |

## Execution Context

- Plan approved: user, 2026-12-31 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: orca; orchestrator claude:opus writes docs, ledger, reviews
- Main executor: claude:sonnet (Orca worker, T1); T2 docs by the orchestrator
- Code reviewer: codex:gpt-6-luna high (read-only)
- Review cap: 2
- Finish: push + PR + merge into staging after ci-ok (user, Plan stop answer)
- Team mode: team (`docs/team.md`)
- Positions: SA=Mikael; ARC=n/a; BE=n/a; FE=Mikael; QA=Mikael

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| plan | – | claude:opus | 7d702bcf11 → 68a292842b | Plan stop (AskUserQuestion, wireframe preview) | 0 | user approved 2026-12-31: Sonnet worker, Codex review, live QA, push + PR + merge after ci-ok |
| launch | T1 | claude:opus | 68a292842b | orca worker-start ctx_9a21b43ab139 (run_f670d244849e) | 0 | spec /tmp/po-draft-deadline/specs/col-t1.md |
| task | T1 | claude:sonnet | 68a292842b → aa8ffa911d | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` | 1 → 0 | RED 10 failed, GREEN 13 passed; logic RED 2 failed → 15 passed; PO UI 1590 passed; web gate 0 |
| security | T1 | claude:sonnet | aa8ffa911d → ebbf24d7b7 | `bun run check:security -- --base <mb> --head HEAD` | 0 | docs/reviews/2026-12-31-po-deadline-column-fe-security.md |
| task | T2 | claude:opus | ebbf24d7b7 → 6ad7996914 | `git diff --stat` | 0 | draft-po-management/ui.md: design decision, column Elements row, detail row |
| review | CODE r1 | codex:gpt-6-luna high | 68a292842b..6ad7996914 | slices k1-code, k1-tests | 0 | k1-code APPROVED; k1-tests REVISE: F1 medium (no list-level test of the tab mapping), F2 medium (Re-review quoted the FAIL run) — both accepted, no lesson (test-scope gaps of this change) |
| live QA | – | claude:haiku | 6ad7996914 | Orca browser, QA clone flamboyan_pdd_qa | 0 | table column after Tanggal PO, identifier clean, status 12px weight 500 no svg, card one line at 390 px, detail date + status; Waiting Approval and Revision empty in data (covered by the k1 fix test); console clean; /tmp/po-draft-deadline/qa/shots2/ |
| fix | col-fix1 | claude:sonnet | 6ad7996914 → ee58bf0843 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-process-deadline.test.tsx` | 0 | d7974bc623 per-tab list test (RED by a broken mapping), ee58bf0843 PASS scan in Re-review; worker added the test hunk with `git apply` instead of Edit (spec deviation, content checked); orchestrator rerun 18 passed |
| review | CODE r2 | codex:gpt-6-luna high | 6ad7996914..ee58bf0843 | slice k2-tests (delta) | 0 | APPROVED |
| lesson | – | claude:opus | ee58bf0843 → 21432829ec | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | L702 from the user correction (first run 1: rule 22 then 21 words; shortened) |
| review | CODE r3 | codex:gpt-6-luna high | ee58bf0843..21432829ec | slice k3-lessons (delta) | 0 | APPROVED |
| verify | – | claude:opus | ee58bf0843 | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | 0; 0 | logic 8300 passed, 6 skipped; UI 8092 passed; later commits docs only |
| finish | – | claude:opus | ee58bf0843 | protected-branch, positions, commit-msg, plan-gate, golden, lessons, parity --strict, check:bun, check:security | 0 (all) | /tmp/po-draft-deadline/scratch/colbf1-9.log |

## Record

Verify: web gate 0 (logic 8300 passed, 6 skipped), test:ui 0 (8092 passed), check:security PASS, parity --strict 0. No route,
config, or dependency change, so no build.

QA report: n/a — Fast tier (`docs/qa/README.md` → When a report is required); live browser QA in the ledger.

Lessons: L702
