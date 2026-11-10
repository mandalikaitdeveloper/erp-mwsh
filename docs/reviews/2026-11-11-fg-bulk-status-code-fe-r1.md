# Bulk FG status frontend code review, round 1

Reviewed commit `0f48218c30cf5746d28edc1e23cebb67baa8cee6`

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: APPROVED
Summary: No high or medium findings at 0f48218c. The bulk status action gates correctly on `inventory:fg:write` and outside Trash. It sends only the checked slugs captured when the dialog opens, guards against a double submit, and clears the selection only while the same selection is still current. Five low findings remain: an error that gets dropped, a generic error message that hides the server reason, a missing test, a wireframe mismatch, and an accessibility gap. Post-merge verification is not complete; see Limitations.

Findings:
- id: F1
  severity: low
  rule: FD03 (never swallow an error), ui.md:39
  path: apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx:86
  evidence: `if (activeSnapshot.current !== snapshot) return;` runs before any error handling. `changeBulkStatus` has no `onError` (apps/web/src/features/inventory/fg/use.fg.ts:145-158). Scenario: the user confirms, then presses browser Back while the PATCH runs. The URL search changes the selection fingerprint, the selection resets to `{}`, and the dialog closes. The server then returns 409 or 500, and the user gets no toast and no blocker list. If the server succeeds in the same scenario, the `onSuccess` notification at use.fg.ts:148 still shows, so the two outcomes behave differently.
  fix: In the stale branch, show the error through `errorAtom`. Use the server message, or a blocker count for `FG_BULK_STATUS_BLOCKED`. Do not touch the dialog state. Add a component test: confirm, change the context while the request is pending, reject, then assert the toast.
- id: F2
  severity: low
  rule: ui.md:39 ("show the failure reason"), FD03
  path: apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx:97
  evidence: Any error that is not a blocker and not 400/422 becomes the fixed text "Gagal mengubah status produk. Coba lagi.". This includes 403 after the user loses the permission, 413, 429, and a 409 with another code. The user retries a 403 for nothing. The sibling `changeStatus` shows `err.message` (use.fg.ts:141).
  fix: `setError({ message: error instanceof ApiClientError && error.message ? error.message : "Gagal mengubah status produk. Coba lagi." })`. Add a 403 case to fg-bulk-permissions.test.tsx.
- id: F3
  severity: low
  rule: FQ02, plan N6
  path: apps/web/src/test/inventory/fg/fg-bulk-permissions.test.tsx:189-199 (diff lines 714-724)
  evidence: The only stale-context test closes the dialog before confirmation. No component test covers a request that finishes after the context changes, so the guards at dialog lines 81 and 86 have no test. The hook tests cover only `clearSelectionIfCurrent`.
  fix: Add one test for success and one for failure that both finish after `tableState.search` changes. Assert no dialog, an unchanged new selection, and the F1 toast.
- id: F4
  severity: low
  rule: docs/modules/inventory/fg/ui.md:13
  path: apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx:112
  evidence: The wireframe shows `Ubah Status @primary`. The trigger is `variant="outline"`.
  fix: Change the wireframe to match the code, or use the primary variant. The visual check (U-05) was not run.
- id: F5
  severity: low
  rule: FU05, DS-A02
  path: apps/web/src/features/inventory/fg/components/fg-bulk-status-dialog.tsx:112-120
  evidence: Above 500 checked FG the trigger is disabled. The reason "Maksimal 500 produk per perubahan" is a separate `<span>` with no programmatic link to the button. Assistive technology announces a disabled "Ubah Status" with no reason.
  fix: Give the span an id from `useId()` and set `aria-describedby` on the trigger while over the limit.

Coverage:
- Files: the whole diff (13 files, including the deleted `use-table-report-selection.test.tsx` that was renamed under plan T5). I also read index.tsx in full at the head, `use-table-report-selection.ts`, `lib/table-report-selection.ts` (presentation keys), `use.fg.ts` (actions and table state), `fg.service.ts` (`toParams` and export callers), the shared `fg.schema.ts` (bulk contract and `exclude_status`), and the `fg.route.ts` query validation. I also checked `SelectForm` (`onValueChange`, `disabled`), `handleApiFormError`, `apiErrorCode`, and `DialogContent` `showCloseButton`. Docs read: ui.md, the plan (tasks, N4–N6, ledger), the FE security evidence, frontend-code-review, and the frontend rule catalog.
- Permission and Trash gating: the bulk action sits inside `<Can perm={PERMISSIONS.inventory.fgWrite}>` and `!table.isTrashMode` (index.tsx:213-229). Trash and Discontinue toggles change the fingerprint and reset the selection. Tests cover a reader, a writer, and Trash. The backend uses the same key (plan T3 and the BE reviews).
- Exact checked snapshot: `form.reset({ slugs: [...slugs] })` runs when the dialog opens. `open` needs `snapshot === selection` by reference, so any change to the selection or context closes the dialog. The slugs are the sorted IDs whose value is exactly `true`. The cross-page test asserts the exact `mutateAsync` call.
- Pending and stale callbacks: the `submitting` ref, `isPending`, and `isSubmitting` guard a second submit. The dialog ignores close requests while busy. `clearSelectionIfCurrent` compares the fingerprint and the selection reference inside the updater. Hook tests cover a newer selection and a newer context. The stale error path is F1.
- Blocker recovery: the client parses blockers with the shared schema after it checks for 409 and the shared code. It shows `code ?? slug`, and both reason labels match ui.md:43. **Keluarkan dari pilihan** removes only the blocked slugs and closes the dialog. Reopening resets the status, so the user must confirm again. The test checks the retry body `["fg-1"]`.
- Accessibility: the dialog has a title and a description. The select has its label. The server error and the blocker header use `role="alert"`. Radix hides the trigger while the dialog is open, so the two "Ubah Status" buttons do not clash. See F5.
- Type contract: the mutation declares `<ResponseFGBulkStatusDTO, ApiClientError, RequestFGBulkStatusDTO>` and has a `mutationKey`. The service has an explicit return type. The form uses `zodResolver(RequestFGBulkStatusSchema)`. FU07 holds: one label map, `Record<FGStatusEnumDTO, string>`, used by the row action, the dialog, and the notification. The frontend has no local wire mirror.
- Upstream filter integration: `toParams` now forwards `exclude_status`. The backend `/`, `/export`, and `/export/print` routes validate `QueryFGSchema`, which accepts it. As a result, the legacy CSV and print exports now also hide DISCONTINUE in the main view, the same as the list. That is consistent, but no test covers it. The refetch and skeleton test group is still there (test lines 276-299).

### Coverage (owasp.md)
- Idempotency: n/a. `RequestFGBulkStatusSchema` has no `idempotency_key`. A replay of the same target status gives `changed_count` 0 (BE N2). A second click is blocked in the client.
- Race conditions: not found. Checked the snapshot reference check, the guarded clear inside the updater, and the pending guards. The stale error UX is F1, which has no integrity effect.
- N+1: not found. One PATCH per confirmation. The test asserts the exact `apiFetch` call (fg.service.test.ts).
- A01 Access control / API1 / API5 / API7: not found. Checked `<Can fgWrite>`, Trash gating, and the backend `requirePerm` per the plan and BE reviews. The UI is UX only.
- A02 Misconfiguration / API8: n/a. No transport or configuration change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found. Codes, slugs, and messages render as React text. No `dangerouslySetInnerHTML`.
- A06 Insecure design / API6: not found. The client sends only slugs and the status. The server owns eligibility.
- A07 Authentication / API2: not found. The request uses `apiFetch` with the existing refresh behavior.
- A08 Data integrity: not found. The UI reports the server's `changed_count`. The cache is invalidated only on success (tested).
- A09 Logging and alerting: not found. No `console` output and no tokens or bodies logged.
- A10 Exceptional conditions: found, F1 and F2 (low).
- API3 Object properties: not found. The shared schema is `.strict()` and the body has only two fields.
- API4 Resource consumption: not found. The client cap shares `FG_BULK_STATUS_MAX_SELECTION` with the server. The blocker list has a schema bound and a scroll container.
- API9 Inventory: not found. The method and path match plan T3 and the service test.
- API10 Third-party APIs: n/a.

Limitations:
- Read-only review with Read, Grep, and Glob. I ran no tests, typecheck, or gates. I could not run `bun run --cwd apps/web check` or `verify-greps.ts`, so any convention, architecture, or palette hit is unconfirmed.
- The evidence lists web typecheck and the 152-test UI run only before the merge. After the merge it lists 23 logic tests, 11 focused UI tests, parity, and the security scan. Nobody has observed a typecheck or the full web gate (conventions, architecture, typecheck, logic) on the merge head. The merge changed `toParams` and brought in `isDiscontinueMode`. Plan line 47 requires `frontend-verify` on the merge head before finish. Treat that as not passed until someone runs it.
- No visual evidence: browser testing was declined, so UIT U-01 to U-05 were not run. Plan T6 asks for a desktop and mobile check of the wrapped selection bar. Wrapping, focus order, and contrast are not verified.
- I did not open the CodeGraph index or the review-lessons file. I checked reuse by hand against `@/lib/api`, `@/lib/utils/error`, `@/hooks`, and `@/components/ui`.

## Author evidence

The merged worktree passed the web typecheck and 492 affected API tests while the review ran.

## Proposed dispositions

- F1–F2. Surface safe client errors, including those received after the dialog closes. Keep a generic message for unknown and server failures.
- F3. Verify late success and failure against a newer selection. Verify the permission error message in an open dialog.
- F4–F5. Use the approved primary action. Associate the limit description with the disabled trigger.
