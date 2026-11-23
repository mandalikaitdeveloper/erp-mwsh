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
| task | T1 | claude:sonnet-5.5 | `126a5ea80` → `a875d5699` | RED: `test:ui -- po-editor.wizard` "2 failed | 19 passed" (supplier step: "expected 1 to be 2"; material step: "expected 3 to be 4", each error text rendered twice). GREEN: `test:ui -- purchase/po` "Tests 611 passed (611)". The editor copies of the supplier_slug and rm_slug errors were removed; the combobox renders them | 0 | `frontend-forms`; no lesson |
| task | T2 | claude:sonnet-5.5 | `a875d5699` → `03cf4313a` | RED: `test:logic -- po-form-required-messages` "3 failed" (`expected 'Too small: expected string to have >=…' to be 'Supplier wajib dipilih'`, same for RM and trim). GREEN: "Tests 3 passed (3)"; `test:logic -- purchase/po` 597 passed. Override in `po.form.schema.ts` only; `packages/shared` untouched | 0 | `frontend-forms`; no lesson |
| task | T3 | claude:sonnet-5.5 | `03cf4313a` → `4b1936b3e` | RED: `test:ui -- po-editor.wizard` "1 failed | 23 passed" (`expected <p …(1)></p> to be null`: the price error stayed after the master price fill). GREEN: "Tests 24 passed (24)"; `test:ui -- purchase/po` 614 passed. Option chosen: a `watch` subscription (`use-revalidate-field-errors.ts`) that calls `trigger(name)` only when `getFieldState(name).error?.type` exists. Why: `watch` reports typing and `setValue` (the master price fill); `mode: "onChange"` would show errors before the first Lanjut and ignores `setValue`; `reValidateMode` needs `isSubmitted`, which `trigger` never sets. `trigger` sends no watch event, so no loop; a field-array parent path has no error `type`, so other lines are not validated early. The `supplier-rm-query` custom error still works (existing tests pass; the line effect sets it again while the list is unsettled) | 0 | `frontend-forms`; no lesson |
| task | CR-r4-F1 | claude:sonnet-5.5 | `42b67d426` → `89cb21d81` | CODE review r4 finding r4-F1 (medium, accepted): a form-level issue on another path stayed stale. RED: `test:ui -- po-editor.wizard` "1 failed | 24 passed" (`expected <p …(1)></p> to be null`: the duplicate-RM message on line 2 stayed after line 1 changed its RM; the duplicate came from a draft with two lines of `rm-a`, because the picker hides RMs chosen on other lines). GREEN: "Tests 25 passed (25)"; `test:ui -- purchase/po` 615 passed. Fix: `useFormState` supplies the error paths (a recursive walk over `errors` that keeps leaf errors with a `type` and skips `root`); on a watch event with any error shown, `trigger` runs for every path whose live `getFieldState` still has an error, plus the changed path. No error shown means no call. No loop: `trigger` sends no watch event (the tests would hang or time out otherwise). The `supplier-rm-query` error keeps working: new test "survives another field change while the supplier RM list is pending" passes (the line effect sets it again) | 0 | `frontend-forms`; `docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r4.md` |
| task | CR-r5-F1 | claude:sonnet-5.5 | `0b51d3a91` → `ee55a8c3e` | CODE review r5 finding r5-F1 (medium, accepted, widened): a re-validation cleared manual errors on unchanged paths. `setError(` types in the PO editor (grep under `features/purchase/po`): `server` (`handleApiFormError`, `use-incomplete-keys.ts`, the discount rule), `validation` (`po-editor.tsx:156`), `supplier-rm-query` (`po-line-editor.tsx`, `use-supplier-rm-submit-guard.ts`). RED: `test:ui -- use-revalidate-field-errors` "3 failed | 3 passed" (`expected undefined to be 'supplier-rm-query'`, same for `server` and `validation`). GREEN: "Tests 6 passed (6)"; `test:ui -- purchase/po` 623 passed. Option chosen: an explicit set of manual types (`MANUAL_ERROR_TYPES`) that are skipped on a path the user did not change; the changed path is re-validated whatever its type. Why: smallest and exact, no schema inspection; a check against zod issue codes would depend on a list of codes that the resolver may extend. A new `setError` type of the PO editor must be added to the set (stated in the code comment). Also found: the render snapshot of the errors was stale after a trigger (react-hook-form replaces the object), so the hook now reads the live `control._formState.errors`. New integration test: a server error on one field survives a change on another and clears when its own field changes. Not RED in jsdom: the supplier-rm-query flicker (the effect re-sets the error within the same flush, and the DOM check passes before and after), so the hook test carries that proof | 0 | `frontend-forms`; `docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r5.md` |
| task | CR-r6-F1 | claude:sonnet-5.5 | `f59dc9338` → `b1fffdfc6` | CODE review r6 finding r6-F1 (low, accepted): the hook read the internal `form.control._formState.errors`. Fix: a ref filled by the public `form.subscribe({ formState: { errors: true }, callback })` of react-hook-form 7.85.0, read in the `watch` callback, unsubscribed on cleanup. RED: `rg -n "_formState" apps/web/src/features/purchase` printed `use-revalidate-field-errors.ts:48` before the change and nothing after (exit 1). The new case ("reads the live errors after a trigger": two schema errors; the first change clears one; the second change calls `trigger` once with only `["items.0.unit_price"]`) passes before and after, because the old internal read was live; it would fail against a stale snapshot, so it guards the subscribe ref. GREEN: `test:ui -- use-revalidate-field-errors` "Tests 7 passed (7)"; `test:ui -- purchase/po` 624 passed | 0 | `frontend-forms`; `docs/reviews/2026-11-23-po-list-infinite-autoload-code-branch-r6.md` |
| self-review FE | – | claude:sonnet-5.5 | `4b1936b3e` | `frontend-security-review` checklist on the branch diff | PASS | `docs/reviews/2026-11-23-po-list-infinite-autoload-fe-security.md` |

## Record

Bug only: the `bug-fix` report goes here at the end.

QA report: `docs/qa/2026-11-23-po-list-infinite-autoload.md` (Q1, Q2)

Lessons: PENDING
