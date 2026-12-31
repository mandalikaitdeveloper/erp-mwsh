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

## Record

QA report: PENDING

Lessons: PENDING
