# CODE review branch r2 — PO Per Item table

- Reviewed commit: `6964c588e08c7796e58c743da86d941f8f1f5f9d` on `bugfix/po-per-item-table`.
- Reviewer: Claude Code 2.1.310, Sonnet, effort medium, read-only.
- Scope: Supplement round 1 with the full Per PO table and frontend security evidence files.

## Reviewer response

Verdict: APPROVED
Summary: `po-list-table.tsx` passes `showPagination={false}` correctly. It keeps its `hasAll` read guards, and the security evidence file matches the diff. I found no new high or medium findings. Round 1 F1 and F2 stay low, and F1 now has direct evidence on the Per PO side (see F1 below).

Findings:
- id: F1
  severity: low
  rule: testing-policy (every bug fix is test-first)
  path: apps/web/src/features/purchase/po/components/po-list-table.tsx:159
  evidence: The Per PO table now has `showPagination={false}`. This prop is the only thing that hides the footer, since the old CSS selector is gone. The round 1 diff shows no test that asserts the footer is absent in Per PO mode. Removing this one line would bring the footer back, and no test would fail. This is round 1 F1, now confirmed from the full file. Severity is unchanged.
  fix: Add a Per PO assertion that `queryByText("Baris")` is null. This is the same fix as round 1 F1.
- id: F2
  severity: low
  rule: -
  path: apps/web/src/features/purchase/po/components/po-list-table.tsx:91-93
  evidence: The "Item" column renders `PurchaseOrderItemsDialog` only when `hasAll(purchaseCapabilityPermissions(category, "read"))` is true. Otherwise it shows a plain count. This guard is existing behaviour, and the dialog's `usePurchaseOrderDetail` call is lazy because it only runs when `open` is true (`po-items-dialog.tsx:32`). There is no N+1 and no authorization gap. I could not find a test for the no-permission branch of this column in the files I read.
  fix: Optional. Add a test that a user without read permission sees a plain count and no dialog trigger. Do not block on this.

Coverage:
- `apps/web/src/features/purchase/po/components/po-list-table.tsx` lines 1–169, read in full.
- `docs/reviews/2026-11-11-po-per-item-table-fe-security.md` lines 1–13, read in full. Its claims match the diff: no new requests, mutations, storage, or dependencies. The route guards and permission checks are unchanged.
- `docs/reviews/2026-11-11-po-per-item-table-code-branch-r1.md` lines 1–58, read in full.
- `/tmp/po-per-item-review.voFz0Z/review-6964c588.diff` lines 1–150.
- `apps/web/src/features/purchase/po/components/po-items-dialog.tsx` lines 1–61, to check for N+1 and the permission guard.
- Frontend rules:
  - No `any`.
  - shadcn components only.
  - Wire types come from `@erp/shared`.
  - The file is under 400 lines.
  - `columns` is memoized with `[hasAll]`.
- OWASP Top 10:2025 and API Top 10:2023:
  - Not found: the diff only adds a render flag. Access control is unchanged because `<Link>` and the dialog are still gated by `hasAll(read)`, and the backend `requirePerm` stays the authority.
  - n/a: injection, SSRF, authentication, cryptography, and logging. This change adds no endpoint, request, or storage.
- Integrity classes:
  - Idempotency: n/a, there is no mutation.
  - Race: n/a, there is no state change.
  - N+1: not found. The detail fetch is lazy and runs once per opened dialog.

Limitations:
- I did not run tests or gates, as instructed. The test-count claims are unverified.
- I did not re-read `docs/product-context.md`, `docs/DESIGN.md`, `rules.md`, or `testing-policy.md` line by line. The change adds a boolean render flag to existing UI and nothing visual, so I applied the rules from `AGENTS.md`.
- Prior coverage applies to the other four files. I did not re-read `data.tsx` or the tests beyond the diff.
- I could not confirm that no test covers the no-permission "Item" column without searching the test directory. I did not do that search.

## Dispositions

- F1: Confirms round 1 F1. Keep the low-risk Per PO test gap on record for this commit.
- F2: Outside the diff. The item-count permission fallback at `po-list-table.tsx:91–93` exists in the parent commit. The change only sets `showPagination` in that file.
- Coverage: Both rounds cover all six changed files. The supplemental round confirms the two files previously reviewed through the diff.
- Result: Approved for `6964c588e08c7796e58c743da86d941f8f1f5f9d`. No high or medium findings remain open.
