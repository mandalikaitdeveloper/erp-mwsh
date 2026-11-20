# Plan: PO editor split under 400 lines

Date: 2026-11-20 · Branch: `refactor/po-editor-split` (flow §2.0) · Tier: Fast · Job: refactor
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: `po-editor.tsx` has 404 lines, over the 400-line advisory limit (F003). Issue #361.
- Expected result: `po-editor.tsx` is under 400 lines with the same behavior. The existing editor
  and wizard tests stay green.
- Non-goals: no change to UI, wording, submit flow, or the destination warehouse options.

## Design

Move the incomplete-key responsibility into a new hook `use-incomplete-keys.ts` in the same
folder, next to `use-clear-warehouse-error.ts`. The hook owns the `incompleteKeys` state,
`markIncomplete` (gate key → form path, `po-editor.tsx:243-255`), the effect that follows
`initial.completeness_missing` (`po-editor.tsx:259-264`), and the derived messages
(`po-editor.tsx:146-150`). It reads `no_additional_charges` and `vat_exempt` itself through
`useWatch`; the editor passes the watched charges in. The editor keeps the submit flow and calls
`markIncomplete` from the hook. Expected size: about 380 lines. The hook imports only
`po-incomplete` (feature root) and `./po-form-path`, so FA04 holds (L191).
Coverage: no behavior change; the existing tests cover the gate-key messages and field errors.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | hooks + components | `apps/web/src/features/purchase/po/components/form/use-incomplete-keys.ts`, `apps/web/src/features/purchase/po/components/form/po-editor.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui -- src/test/purchase/po` and `test:logic` on `src/test/purchase/po` green before and after (L074); `wc -l` of `po-editor.tsx` < 400; web typecheck | – |

## Execution Context

- Plan approved: user, 2026-11-20 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet (subagent of this session)
- Code reviewer: none (refactor on Fast, flow §2.0)
- Review cap: n/a
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=n/a; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Fast: the verify output goes here.

QA report: n/a — solo mode, Fast refactor

Lessons: PENDING
