# Frontend Security Review — PU3 transaction control, track fe-integration (T76, T76 follow-up 1, T77)

Scope: apps/web/src/features/purchase/po (detail mounts, revision actions and dialogs, WO return item, proposed print reader, shared explainTooLarge), range 6f82e0bffc..HEAD
Skill: frontend-security-review
Findings: 1. apps/web/src/test/purchase/po/po.cross-track-keys.test.ts — low, FS03: no test shows that `category_name` and `category_slug` of a proposed charge row are HTML-escaped in the print (the code escapes them in `renderCharges`; the escaping test L595 in po-print-preview.test.ts covers notes, item name, supplier name, quantity, price, and term percent only).
Remediation: finding 1 fixed by the test `L595: the label and the category keys of a proposed charge row are escaped (FS03)` in po-print-preview.test.ts (accepted and fixed). RED: with `escapeHtml` removed from the label and category cells of `renderCharges`, the test failed; the escape was restored and the test passes. `supplier_name` was already covered by the L595 test of the supplier name.
Re-review: the fix test (commit 1a446b3ec2) and the PASS status were committed, then the scan ran again (security-quality: PASS (409 changed files, 2 security scope(s)))
Re-review: QA fix rounds 1 and 2 (commits 2c16361c0f..b8ae613c4b) changed UX gates only: the bell shows for a holder of a `purchase:po:<category>:order` key (the API still returns only the rows of the token), the approve and correction actions hide under act-as (the API answers 403 ACT_AS_BLOCKED), the edit page submit follows the blocker state, and the approve dialog renders the 422 `details.missing` keys through fixed label maps as React text (no HTML). No new finding; the scan ran again (security-quality: PASS (420 changed files, 2 security scope(s)))
Re-review: QA fix item 9 (BB25, commit 1543471981) renders `revision_no` and `signed_document_name` of the timeline as React text in `po-timeline.tsx` (no HTML, no new input path); no new finding; the scan ran again (security-quality: PASS (423 changed files, 2 security scope(s)))
Re-review: CODE finding q1-s3-F1 (commit f514138074) widens the bell guard to the `purchase:po:<category>:write` keys; it is a pure permission check (UX only), the API still lists only the rows of the token; no new finding; the scan ran again (security-quality: PASS (423 changed files, 2 security scope(s)))
Re-review: QA fixes BB74 (commit d782fcc3fe) and BB15 (commit a6ff3feec4): the editor shows the stale-draft notice only for a version code and shows the server message of any other 409 as text; the approval progress read is fetched again after a PO command. No new input path, no token or storage change; no new finding; the scan ran again (security-quality: PASS (443 changed files, 2 security scope(s)))
Re-review: QA fix BB35 (commit 173ef9bbd8) disables the PO date, numbering, charge flag, and charge controls of the Ubah PO drawer while a revision waits; UX only, the server still refuses the changes (409 PO_REVISION_PENDING); no new input path; no new finding; the scan ran again (security-quality: PASS (447 changed files, 2 security scope(s)))
Status: PASS

## Entry points reviewed: 6

1. Header "Setujui Revisi" → `RevisionApproveDialog` → `useActionRevisionApprove` → `revision.service.approveRevision` → `POST /purchase/po/:slug/revisions/:revision_slug/approve`, multipart (backend: `requireAnyPerm(...approve)` + `forbidActAs`, revision.route.ts:32-39; the service checks requester and creator, AB1).
2. Header "Kembalikan Revisi" → `RevisionReturnDialog` → `useActionRevisionReturn` → `POST …/return` (backend: `requireAnyPerm(...approve)` + `forbidActAs`, revision.route.ts:40-47).
3. Banner "Tarik Revisi" → `RevisionWithdrawDialog` → `useActionRevisionWithdraw` → `POST …/withdraw` (backend: `requireAnyPerm(...amend, ...order)`, no act-as block by design, BR29; the service checks the key of the revision type).
4. "Lainnya → Kembalikan WO ke PPIC" → `WorkOrderReturnDialog` → `POST …/work-order-returns/preview` and `…/work-order-returns` (backend: `requireAnyPerm(...delete)`; the service checks `:delete` and `:write` of the PO category, work-order-return.service.ts:246, :309-311).
5. Detail reads `useRevisions` and `useRevision` → `GET …/revisions` and `…/revisions/:revision_slug` (backend: `requireAnyPerm(...read)`).
6. Proposed print "Cetak Usulan" → `printProposedPurchaseOrder` (no request; reads the revision read already in memory).

## Checked, no issue

- Authorization (FS01), three layers: no new route or sidebar entry (the detail route keeps its guard). Control layer: "Setujui Revisi" and "Kembalikan Revisi" show only with `pending_revision.viewer_can_decide` and not under act-as (`isActAsAtom`); the two dialogs return `null` for the same cases. "Kembalikan WO ke PPIC" needs `poPermission(category, "delete")` and `poPermission(category, "write")` from `PERMISSIONS` (no raw string), a `DRAFT`, and a Recommendation allocation. The backend route lets any delete-key holder in and the service needs both keys, so the UI matches the service and fails closed. "Tarik Revisi" follows `viewer_can_withdraw`; the server decides the key by type. The backend is the authority for every action.
- Act-as: the web hides approve and return like the backend `forbidActAs`. The WO return and the withdraw have no act-as block in the backend, and the web does not hide them under act-as either. The two agree; the product choice is not changed here.
- No client authority (FS09, FD09): the approve and return bodies hold the reason, the key, and the file only. Totals in the approve summary come from the server compare rows (`total_amount`) and are display only. No status, owner, or total goes into a request. The WO return body holds the checked WO ids, the reason, `expected_version`, and the key.
- Idempotency (FS10, FS12): the three revision dialogs and the WO return dialog use the command slot (`useCommandOutcome`): one key per attempt, the key stays while the outcome is uncertain, a resend reuses key and payload, the identity is read at each send. The dialogs mount only while open, so a reopen starts a new attempt. No key per click.
- Rendering (FS03): no `dangerouslySetInnerHTML`, `eval`, or `href` from user data in the range. `po-print.ts`: every interpolated value of the proposed print passes `escapeHtml` (supplier text from `supplier_name`, item name, SKU, unit, quantity, price, amount, reason, charge label, `category_name`, rate, term percent, dates, notes, number label and note). The category keys feed only `treatment` and `billedBy`, which the reader checks against a closed list, and `categoryName`, which `renderCharges` escapes. The banner, section, and dialogs render the reason and the names as React text.
- Tokens and session (FS02), transport (FS07, FS08), env (FS05), redirects (FS04), errors (FS06): no change. No Web Storage, no `fetch`, no `VITE_*`, no navigation from a search value, no `console.*` and no `error.stack` in the added lines. `explainTooLarge` is moved to one helper with the same text.
- Personal data in URL (FS11): none. The anchor `#revisi` is a literal.
- HTTP N+1 (FD06): the detail adds two reads: the list (only when `revision_no ≥ 1` or a revision waits) and one revision read (only for a decider, or when a panel is open). No call per row.
- Uploads and downloads: no new upload field; the approve dialog (T58) holds the file input. The file name is never used as a path.
- Dependencies: no package change.

## Coverage (owasp.md)

- Access control: UI hints match the backend keys; the backend is the boundary.
- Injection and XSS: the print builder escapes every value, React text elsewhere. Finding 1 is a test gap only.
- Idempotency and race conditions: one key per attempt; the uncertain state keeps key and payload.
- N+1: none (HTTP).
- Sensitive data: nothing stored or logged.

## Verification run

- `bun run --cwd apps/web test:logic src/test/purchase/po`: exit 0, 1572 passed, 6 skipped (after the fix test).
- `bun run --cwd apps/web test:ui src/test/purchase/po`: exit 0, 1697 passed.
- `bun run --cwd apps/web typecheck:heap`: exit 0.
- `bun scripts/base-branch.ts --fetch --require`: `refs/remotes/origin/staging`. `verify-greps.ts`: exit 0, no hit (6a-6i, 9082 added lines). No `fetchQuery` or `fetchInfiniteQuery` in the new tests (FD05, L680).

## Scan output

Command: `bun run check:security -- --base cb69d27293 --head HEAD` (base = merge base with `origin/staging`), run after the commit of the PASS status.

```
security-quality: PASS (409 changed files, 2 security scope(s))
```

