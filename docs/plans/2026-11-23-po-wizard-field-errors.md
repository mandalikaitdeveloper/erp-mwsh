# Plan: PO wizard field errors

Date: 2026-11-23 · Branch: `bugfix/po-list-infinite-autoload` (fourth plan mini on this branch, user request "fixed sekalian")
Tier: Bug · Job: bugfix · Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: on the PO wizard, Supplier and RM required errors show twice and in English, and every field error from a
  failed "Lanjut" stays after the value becomes valid (QA findings Q1, Q2, and the duplicate seen in the user's
  screenshot of 2026-11-23).
- Expected result: each field error shows once, in Indonesian, and disappears as soon as the field becomes valid.
- Non-goals: the shared wire schema messages in `packages/shared` (contract file; the form schema owns the UI text),
  other forms that use `EnhancedCreatableCombobox`, the wizard step order.

## Design

- Capture: QA report `docs/qa/2026-11-23-po-list-infinite-autoload.md` BB10 and BB12; user screenshot: RM "KEM-GIF"
  chosen, "Too small: expected string to have >=1 characters" shown twice under it. The `main` build shows the same.
- Expected result source: `AGENTS.md` (UI text is Indonesian); the user ("fixed sekalian", 2026-11-23).
- Cause 1 (duplicate): `EnhancedCreatableCombobox` renders its own `fieldState.error`
  (`apps/web/src/components/ui/form/createable.combobox.tsx:198`); the PO editor renders the same error again
  (`po-line-editor.tsx:260-262` for `rm_slug`, `po-editor.tsx:264` for `supplier_slug`).
- Cause 2 (English): `rm_slug` and `supplier_slug` use `.min(1)` with no message (`packages/shared/src/purchase/po/po.schema.ts:108,172`),
  and the form schema does not override them, so Zod's default text shows.
- Cause 3 (stale): `useForm` has the default modes (`po-editor.tsx:81-84`); `reValidateMode: "onChange"` acts only after
  `handleSubmit`. The wizard validates a step with `form.trigger(...)` (`po-editor.tsx:230`), so later changes never
  re-validate. Fix: while a field has an error, re-validate that field when its value changes (user input or `setValue`,
  e.g. the master price fill).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | form | `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx`, `po-editor.tsx`, `apps/web/src/test/purchase/po/components/po-editor.test.tsx` | `frontend-forms` | UI test fails first: after a failed "Lanjut", the RM and Supplier errors each render once | – |
| T2 | fe | FE | form schema | `apps/web/src/features/purchase/po/components/form/po.form.schema.ts`, its test | `frontend-forms` | Test fails first: empty `supplier_slug` gives "Supplier wajib dipilih"; empty `rm_slug` gives "Bahan baku wajib dipilih" | T1 |
| T3 | fe | FE | form | `apps/web/src/features/purchase/po/components/form/po-editor.tsx`, `po-editor.test.tsx` | `frontend-forms` | UI test fails first: after a failed "Lanjut", typing a qty clears "Qty Pesan wajib diisi", picking an RM clears its error, and the master price fill clears "Harga Satuan wajib diisi"; no error shows before the first "Lanjut". Then `frontend-verify`. Hand-off: code review | T2 |

## Execution Context

- Plan approved: user, 2026-11-23 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:sonnet-5.5 (user, 2026-11-23)
- Code reviewer: codex:gpt-6-luna medium (user, 2026-11-23, same branch)
- Review cap: 5
- Finish: stop before push
- Team mode: solo
- Positions: SA=n/a; ARC=solo; BE=n/a; FE=solo; QA=solo

## Ledger

Format: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: `docs/qa/2026-11-23-po-list-infinite-autoload.md` (Q1, Q2)

Lessons: PENDING
