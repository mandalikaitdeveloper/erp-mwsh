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
- Not reproduced locally: a discount that adds to the total. Nine live sequences and 44 backend discount tests
  subtracted it every time (server `purchase-order.shared.ts:216-218`, preview `po-charge-scope.ts:40`).
  Production showed the cause: an old PO row with the snapshot LANDED_COST (BR9), see Record → Related risks.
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
| repro | T1 | claude:opus-5-5 | ef111a377 → scratch | `bun run test:ui -- po-wizard-summary.test.tsx` (scratch worktree) | 1 (RED) | Unable to find /Diskon: − Rp100\.000/; live shots /tmp/po-discount/shots/04, 07 |
| build | T1 | claude:opus-5-5 | ef111a377 → 802e377a3 | `bun run --cwd apps/web test:ui -- po-wizard-summary + po-editor.wizard.integration + po-editor.wo-single-approval.integration`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | 0, 0 | 48 passed; tsc clean; live step 4 shows "Diskon: − Rp50.000" |
| security | T1 | claude:opus-5-5 | 802e377a3 → 2nd evidence commit | `bun run check:security -- --base ef111a377 --head HEAD` | 0 | security-quality: PASS (5 changed files, 1 security scope(s)) |
| CODE r1 | T1 | codex:gpt-6-luna medium | 7f8eff5e9 | `codex exec -s read-only` | 0 | APPROVED, 0 findings |
| history split | T1 | claude:opus-5-5 | 802e377a3 → 0d47baeda + d588d7101 | `bun run check:plan-gate` | 0 | plan-gate: ok. The fix commit held the plan and the code; the plan now comes first (same trees). Old → new: 802e377a3 → d588d7101, 415afd11b → 5f2addb22, a815b1d05 → 7d381c2e9, 7f8eff5e9 → 38f06c912, bcf647835 → 7cc4f1487 |
| self-review FE | T1 | claude:opus-5-5 | 65ea839ea | `frontend-security-review` checklist on the own diff | 0 | docs/reviews/2026-12-10-po-discount-summary-sign-fe-security.md: no finding; display-only change |
| verify | T1 | claude:opus-5-5 | 65ea839ea | `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui` | 0, 1 → 0 | gate: 490 files, 4599 tests passed. test:ui: 3783/3784 passed; `qc/sampling-standard/sampling-standard-edit.test.tsx` T22.15 timed out (74 s > 60 s) in the full run, outside this diff; the file alone passed 62/62 in 25 s. no lesson: load timeout of an unrelated file |
| finish checks | – | claude:opus-5-5 | 65ea839ea | check:security, check-parity --strict, check:bun, check-commit-msg, check:plan-gate, check:golden, check:positions, check-protected-branch, lessons check | 0 | security-quality: PASS (10 changed files, 1 security scope(s)); parity 0 error; Bun 1.4.5; 8 subjects ok (1 length warning); plan-gate ok; golden ok; positions 0 error; lessons ok (118 active, fold due) |
| CODE r2 | T1 | codex:gpt-6-luna medium | 47e2322af | `codex exec -s read-only` (delta) | 0 | APPROVED, 0 findings; docs/reviews/2026-12-10-po-discount-summary-sign-code-branch-r2.md |

## Record

```markdown
Bug: the PO wizard step 4 "Ringkasan" shows a discount row without a minus sign ("Diskon: Rp100.000 · Diskon"), on create and on edit, while step 3 and the total show it as a deduction.
Root cause: `po-wizard-summary.tsx:98` formatted every charge with `formatCurrencyAmount` and never read the treatment; it also read the raw form treatment, not the BR8 pair of the step-3 preview (`po-charge-preview.ts:15`) — evidence: live repro `/tmp/po-discount/shots/04-wizard-ringkasan-before-save.png`, failing test below.
Fix: `po-editor.tsx` gives the summary the BR8-resolved treatment per row; `po-wizard-summary.tsx` shows a DISCOUNT row with `formatDeduction` or "− n%" (802e377a3).
Test: po-wizard-summary.test.tsx "shows a discount row with a minus sign" — failed before (Unable to find /Diskon: − Rp100\.000/), passes after; sibling "shows a percent discount with a minus sign and a percent charge without one".
Verification: test:ui po-wizard-summary + po-editor.wizard.integration + po-editor.wo-single-approval.integration: 3 files, 48 passed; web typecheck (heap 8192) exit 0; live check of draft po-752c8fe4-b57 step 4 shows "Diskon: − Rp50.000". Backend discount suites (writers, lifecycle, calc, routes): 44 passed. The full gate follows in branch-finish §2.
Security: none — checked: display-only change, React text rendering, treatment never sent (po-form-payload.ts:94-96), no new API call; check:security PASS (5 changed files, 1 security scope(s)); docs/reviews/2026-12-10-po-discount-summary-sign-fe-security.md.
Review: docs/reviews/2026-12-10-po-discount-summary-sign-code-branch-r1.md — APPROVED (round 1, codex:gpt-6-luna medium, commit 7f8eff5e9)
Related risks: "Total PO goes up" was not reproduced locally (9 live sequences, 44 backend tests). The production check (2026-12-10, read-only) found its cause: PO-202611-0007 was ordered on 2026-11-10 with a "Diskon" row snapshot LANDED_COST, before the category became DISCOUNT (2026-11-11). BR9 keeps that snapshot, and the amend drawer sends `charges` only when they change (`po-amend-payload.ts:73`). A user amend that changed the label on 2026-12-10 corrected it (total 1,789,886,032 → 1,708,625,968). No stale row is left. The user chose a Rollout note, not code: po-discount README → Rollout step 4. Typing a large value while the type is "Persentase" shows a negative payable preview until the type changes (the warning shows; the server refuses).
Lessons: L529, L530
Fold due: 118 active lessons
```

QA report: n/a — Bug tier (docs/qa/README.md → When a report is required)

Lessons: L529, L530
