# Plan: po-discount-summary-sign

Date: 2026-12-10 · Branch: `bugfix/po-discount-summary-sign` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase/po-discount](../modules/purchase/po-discount/README.md)

## Brief

- Goal: the step-4 summary ("Ringkasan") of the PO wizard shows a discount row without a minus sign.
- Expected result: in create and edit, the summary shows each discount row as a deduction ("− Rp100.000",
  "− 10%"), with the same treatment as the step-3 preview.
- Non-goals: server totals (correct), the detail screen, print, amend drawer (they already show the minus sign).

## Design

- Symptom (user, 2026-12-10): on create (manual or WO) and on edit, a "Diskon" row is not shown as "−",
  although the total goes down. On edit it "sometimes works": step 3 shows "− Rp100.000", step 4 shows
  "Diskon: Rp100.000 · Diskon". Live repro: draft `po-752c8fe4-b57`, `/tmp/po-discount/shots/04-*.png`, `07-*.png`.
- Not reproduced: a discount that adds to the total. Nine live sequences and 44 backend discount tests
  subtracted it every time (server `purchase-order.shared.ts:216-218`, preview `po-charge-scope.ts:40`).
- Expected result source: `docs/modules/purchase/po-discount/README.md` BR2 ("every screen shows it as a
  deduction", `po-discount.ts:8`) and AC15.
- Root cause: `po-wizard-summary.tsx:98` formats every charge with `formatCurrencyAmount` and never reads
  the treatment. It also reads the raw form `treatment`, not the BR8 pair that the step-3 preview resolves
  (`po-charge-preview.ts:15`), so a legacy `LANDED_COST` "Diskon" row would also miss the sign.
- Fix: `po-editor.tsx` passes the BR8-resolved treatment of each row (`previewChargesFromForm`) into the
  summary values. `po-wizard-summary.tsx` shows a `DISCOUNT` row with `formatDeduction` (FIXED) or "− n%".
- Failing test (RED in scratch): `po-wizard-summary.test.tsx` → "shows a discount row with a minus sign".

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | components | `apps/web/src/features/purchase/po/components/form/po-wizard-summary.tsx`, `po-editor.tsx`, `apps/web/src/test/purchase/po/components/po-wizard-summary.test.tsx` | `frontend-ui` | `bun run --cwd apps/web test:ui -- src/test/purchase/po/components/po-wizard-summary.test.tsx` (fails first) + web typecheck | – |

## Execution Context

- Plan approved: user, 2026-12-10 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push (default)
- Team mode: team
- Positions: SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=n/a; FE=mikaeladityan.99; QA=mikaeladityan.99

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: PENDING

Lessons: PENDING
