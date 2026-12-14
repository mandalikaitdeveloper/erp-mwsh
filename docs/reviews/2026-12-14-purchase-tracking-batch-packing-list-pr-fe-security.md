# Security review: fe track of the two UI fixes in PR #927

Date: 2026-12-14
Branch: feature/purchase-tracking-batch-packing-list
Diff: T2 of docs/plans/2026-12-14-purchase-tracking-batch-packing-list-pr.md (`po-charges-editor.tsx`, `date-picker.tsx`, `request-correction-rows.tsx`, two test files)
Position: FE
Checkpoint: T2

Scope: apps/web (charge row layout of the financials sheet; shared date picker; correction dialog date field)
Skill: frontend-security-review
Findings: 0 found. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security -- --base 826486538163a5f9365209d5d057528deb82da1b --head HEAD` (result in the plan ledger).
Status: PASS

## Scope of the walk

Entry points changed: none added. The charge row keeps its form fields, names, and `register` bindings; only the classes and two visible labels changed. `DatePickerField` is the standalone form of the existing `DatePickerForm` (which now delegates to it): same Popover and Calendar, same `YYYY-MM-DD` value, no storage, no URL, no network call. The correction dialog replaced a native date input by that picker; the request body is built by `buildCorrectionRequest` from the same draft strings as before, and the backend still validates every suggestion.

Checklist: 1 authorization: no screen, route, or button added. 2 tokens, 3 transport, 4 env: untouched. 5 rendering: no `dangerouslySetInnerHTML`; labels are static text. 6 redirects: none. 7 errors: unchanged. 8 client trust: the picker returns a date string only; no authority field is sent. 9 uploads: none. 10 dependencies: none changed.

### Coverage (owasp.md)

- Idempotency and race conditions: unchanged (the dialog keeps its command key logic; tests pass). N+1: none.
- A01 / API1 / API5: no change. A02 to A10 and API2 to API10: n/a, presentation only.

## T3 addendum (QA fixes of PR #927)

Files: the PO and tracking components named in T3 and their tests. No route, input, storage, URL, or network call was added. The batch row hides two buttons for \`in_delivery\` (UX only; the server refuses the same writes). New text is static Indonesian labels. \`DatePickerField\` and the table formatting are unchanged by T3. Findings: 0. Status: PASS.

