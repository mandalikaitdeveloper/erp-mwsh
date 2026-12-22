# CODE review for physical receipt notes

Reviewed commit: 6ca055dcd37a9b3ba355962c5f8139a90f7935fb
Base: ed062d6ffcab31fd7ddd37e3079fb702c8ebce69
Reviewer: Claude Code, Opus, high effort, read-only CLI (Read, Grep, Glob)
Builder: Codex GPT-6
Round: 1
Verdict: APPROVED

## Reviewer reply

**Verdict: APPROVED**

**Summary**
Commit 6ca055dcd removes only the general Catatan from Terima Fisik. That covers the textarea, the form field, its default, the value restored on retry, the client check, the error mapping and the request property. The excess-quantity reason (BR26) is untouched. So are the Catatan fields on the other forms (decision, final, arrival edit), the API and shared contract, and the display of old notes. I found no defect.

**Findings**

| # | Severity | Rule | Path:line | Evidence | Fix |
|---|---|---|---|---|---|
| 1 | Info | flow §5 evidence / FS verify | `docs/plans/2026-12-21-remove-physical-receipt-notes.md:43-47` | The ledger stops at T2 GREEN. It has no T3 row and no `apps/web gate` result (conventions, arch, typecheck) after the change. The only preflight is at `aa8dd20f0`, before the change. Vitest does not typecheck. | Run `frontend-verify` on the final commit before `branch-finish` and add the T3 and verify rows to the ledger. This fits flow step 8, so it is not a blocker. |

**Evidence checked**
- **Request body:** it is now `{ received_on, items }` (`incoming-receive-dialog.tsx:216`), spread into `receive.submit` (`:231-238`). No other code adds `notes`:
  - The hook `use.incoming.ts` has no `notes` reference.
  - `incoming.service.ts:63-65` only serializes what it is given.
  - The `notes` key in the service `Pick` type (`incoming.service.ts:53`) is optional, so omitting it type-checks.
- **Shared schema:** `notes: StockNotesSchema.optional()` (`incoming.schema.ts:258`). Removing `notes` from `.pick` (`:32`) is valid because only `received_on` and `items` are required.
- **Server:**
  - Storage: `data.notes?.trim() || null` (`incoming.receive.service.ts:255`). The receive writes only the new `purchaseReceipt` row and never overwrites the arrival's `incoming.notes`, so old notes stay.
  - Idempotency hash (`:142`): an omitted note gives `null`. That equals the old empty-string case (`optionalText("")` → `undefined`), so old and new retries hash the same.
- **No leftover references:**
  - `optionalText` is still used for `sj_number` (`:233`), so its import stays correct.
  - The `TextareaForm` import was used only by the removed field.
  - `ReceiveFormValues` is also used by `receive-documents.tsx`, which does not read `notes`.
- **Tests:**
  - `incoming-receive-dialog.test.tsx:466-470` checks that Catatan is absent in both DIRECT and COUNT (`it.each`).
  - `:508` checks that the request has no `notes` property. The old body had `notes: undefined`, and `toHaveProperty` treats that as present. So this assertion really failed before the change, which matches the 3 reported RED failures.
  - AC28 and AC29 (no reason at 7,200; reason required at 7,300; refusal at 7,921) still pass.
- **Docs:**
  - The `arrival-document/ui.md` form table and wireframe drop `notes`. The button label change to "Terima ke Gudang QC" matches the button the tests check.
  - The `final-decision/ui.md` dialog text is updated and follows the writing standard.
  - `arrival-document/api.md:47` still lists `notes` for the receive route. That is correct, because the API still accepts it.

**Coverage (frontend-code-review + OWASP)**
- **Frontend rules:**
  - FF02/FF05: the form schema is still derived from `@erp/shared` with `.pick`, with no local wire mirror and no `z.coerce`.
  - FS12: the retry restoration (`attemptValues`) and the resend path are unchanged apart from the removed field.
  - DS-N: no raw controls were added.
  - Layer direction is unchanged.
- **A01, API1, API5:** the route permission and the PO category check are unchanged; there is no client-side authorization change.
- **A03:** no dependency change.
- **A05:** this removes a free-text input and adds no rendering sink.
- **A06:** the excess-quantity reason is still checked on the client and the server.
- **A08:** omission is valid under the strict schema, and the hash stays deterministic.
- **A09:** no logging change.
- **A10:** error mapping for every remaining path is intact; the `notes` mapping went with the field.
- **API3:** no new properties.
- **API4 / API9 / API10:** no change.
- **A02 / A04 / A07:** no change.
- **Idempotency and race:** unchanged.

**Limitations**
- **Not executed:** per instruction I ran no tests, gate, typecheck or browser. The RED, GREEN and security-scan results come from the plan ledger and the coordinator's report. I did not see them myself.
- **Partial reads:** I read the dialog, test, service, schema and receive-service files only in the line ranges cited above.
- **No CodeGraph:** I did not use CodeGraph. I found references with Grep, limited to `apps/web/src/features|test/qc/incoming` and `docs/modules`.

## Disposition

1. Accepted (information only). The plan ledger records T3 and the final verification after review.
   No source change is required.

Candidate lessons: none. The final checks follow the approved review as scheduled.
