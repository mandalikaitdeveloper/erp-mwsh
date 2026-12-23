# Plan: actual box contents in Cek Kuantitas

Date: 2026-12-24 · Branch: `feature/qc-count-actual-content` (flow §2.0) · Tier: Fast · Job: feature
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)

## Brief

- Goal: the column Issue asks for the missing pcs and calls them "Jumlah isi". QC staff read that as the contents of the box.
- Expected result: QC types what a box really holds, and the form shows the Selisih at once (BR72).
- Non-goals: the API, the contract, the stock calculation, the weights of a KG lot, and the prints.

## Design

- The request already holds `findings[].content_qty`, so only `apps/web` changes. The form field `reject_qty` becomes `content_qty`.
- `countColumns` adds `reject_content_qty`. The column shows it as "Jumlah isi", with `difference_qty` as "Selisih lot".
- A stored draft of the old form holds the missing pcs. `parseCountDraft` converts it, so an old "2" never reads as contents of 2.
- The two columns stay (BR2, BR31). A value on the wrong side of Isi per Box is refused at its field.
- Risk: staff who still type "2" for "2 missing" record a box with 2 pcs. The Selisih of the row (−23) shows it before the save.

Coverage: C1–C10 Clear. The user confirmed the example table and the refusals on 2026-12-24.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | schema | `apps/web/src/features/qc/incoming/incoming-count-form.schema.ts`, `incoming-count-forms.ts` | `frontend-testing` | `bunx vitest run src/test/qc/incoming/incoming-count-form.schema.test.ts` (fails first) | – |
| T2 | fe | FE | ui | `components/count-columns.tsx`, `components/lot-check-view.tsx`, `components/count-lot-dialog.tsx` | `frontend-ui` | `bunx vitest run src/test/qc/incoming/incoming-count` (fails first) | T1 |
| T3 | docs | ARC | docs | `docs/modules/qc/final-decision/` | `module-documentation` | BR72 and AC103–AC105 match the code | T2 |

## Execution Context

- Plan approved: user, 2026-12-24 (Plan stop, flow §5)
- Execution mode: 1
- Transport: inline
- Main executor: claude:claude-opus-5-6 (this session)
- Code reviewer: codex, chosen by the user
- Review cap: 2
- Finish: stop before push
- Team mode: team
- Positions: SA=n/a; ARC=Kujangga; BE=n/a; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

PENDING
