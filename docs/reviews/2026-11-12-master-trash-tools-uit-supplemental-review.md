# Supplemental CODE review: PR #293, Trash UIT record delta

- Integrated commit: `4358c794878274693a0740b05a17e304ed4873e2`
- Scope: the post-approval UIT record change only (`trash-uit-record.diff`). It touches the `docs/testing/master-trash-tools-fe-uit.md` status lines and row U-03.
- Mode: read-only. I ran no shell, tests, or gates.

## Verdict

**APPROVED with two low findings.** Neither finding blocks the merge. The delta is documentation only. No statement in it contradicts the r3 record or the code at the integrated commit. Two statements in the record claim a little more than the tests check.

## Findings

**L1 (Low): U-03 says "Automated pass" for Supplier, Fragrance, Outlet, and Warehouse, but those tests do not check that Cancel keeps the rows.** [Certain]
- `apps/web/src/test/reports/master-trash-tools.test.tsx:105-111` opens the dialog. It checks the filter text, the confirm label, and the Outlet and Warehouse scope text, then clicks **Batal**.
- The test does not assert that the dialog closes. It does not assert that `clean.mutate` is not called. `listActions()` returns a new `vi.fn()` on each render, so the test cannot make that assertion.
- The list data is `[]` (`:12`), so the test has no rows to keep.
- FG does check this part: `fg-bulk-permissions.test.tsx:203-204` asserts that `clean.mutateAsync` is not called after **Batal**.
- The risk to how the app behaves is low. Each list calls `clean.mutate()` only from `onConfirm` (for example `features/warehouse/components/index.tsx:205`). The gap is in what the record claims.
- Fix: either lift `clean.mutate` into a hoisted mock and assert `not.toHaveBeenCalled()` after **Batal**, or change the four-list result to say that the cancel half is not asserted.

**L2 (Low): The RM cleanup dialog has no automated or manual U-03 result, and the record does not say so.** [Certain]
- The old U-03 step named "RM or FG". The new step names no list, and the result lists every list except RM.
- `/inventory/rm` is still in scope (line 8). The RM dialog has the filter and stop-on-reference text at `features/inventory/rm/components/index.tsx:125`.
- I found no component test that opens it. Under `test/inventory/rm/`, only `use.rm.test.tsx` and `rm.service.test.ts` cover `clean`.
- Fix: add "RM: not covered, manual pending" to U-03.

**Wording notes (not defects):**
- "The dialog includes records outside the filter" is loose: the dialog says the cleanup includes them. The old text "cleanup covers all Trash" was also dropped. The intent is still clear. Optional: "The dialog states that cleanup covers all Trash, including records outside the filter."
- The "where applicable" clause matches the code [Certain]:
  - FG says which records are kept: `:202`.
  - Outlet says which records are kept, and Warehouse says what stops the cleanup: `:109-110`.
  - Supplier and Fragrance have no scope clause, as the r3 record says.
- `FE source: 60d37cb2` matches the commit approved in r3. The integrated head is `4358c794`, which adds the Forecast merge. This is fine because the line records where the targeted tests ran.
- The status line still says "Manual cases pending". You reported a manual FG check: the cleanup dialog opened and canceled against a local restored database. The record does not include that check or the 1,772-test combined run. You can add both if you want this record to be the evidence. As it stands, "pending" is accurate for the record.

## Limitations

- I ran no tests or gates. The 66, 48, and 4 test counts, the combined 1,772-test UI run, and the manual FG check are the author's claims. I did not reproduce them.
- I compared the Trash implementation only for the four lists' test file, the FG cleanup test, and the cleanup dialog descriptions. I did not re-check that the r3 implementation patch matches the integrated commit verbatim; I relied on your statement.
- I did not review the Forecast RM note changes. They are in a separate round.
- I did not read the Outlet, Warehouse, or RM clean services. Whether the dialog text matches backend behavior is still covered only by the r3 record.

## Dispositions

- L1: Accepted as an evidence gap. The local restored-database check opened and canceled the FG cleanup dialog. The other list tests check dialog text and the available actions.
- L2: Accepted as a coverage gap. The local browser check did not cover RM Trash.
- The prior Trash implementation patch matches the integrated patch when the supplemental UIT record and the Forecast note change are excluded.
