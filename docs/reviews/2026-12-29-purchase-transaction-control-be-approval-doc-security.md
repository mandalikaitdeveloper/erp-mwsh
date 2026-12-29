# Security review — purchase transaction control, be-approval-doc track (T25–T28)

Plan: `docs/plans/2026-12-29-purchase-transaction-control.md`, task T29.
Diff: `git diff 8bed03f2a6..HEAD -- apps/api` (T25 signed document reads, T26 detail fields, T27 approval progress, T28 approval worklist; 8bed03f2a6 is the Fork SHA).
Reviewer: claude:claude-sonnet-5-5 (building session, flow §7). The CODE review by another model family follows.

Scope: apps/api/src/modules/application/purchase/po (signed-document route, controller, service; approval progress read; `resolveDetail`, `listApprovals` in `po.service.ts`; `mapPurchaseOrderDetail`), tests under apps/api/src/test/purchase/po
Skill: backend-security-review
Findings: F1 low (S22, D10): the signed document list read had no `take`. F2 low (S22, D10): the approval worklist read of the matching set had no `take`. F3 info (S22): the approval progress allocation read has no `take`. F4 info (S19): `inline` disposition of a presigned URL. No high or medium finding.
Remediation: F1 and F2 accepted and fixed in commit `778c238307`. F3 and F4 rejected, dispositions below.
Re-review: F1 and F2 RED: with the `take` lines removed, the two new tests failed (`approvals-worklist.test.ts` "sends LIMIT 5000", `signed-document.service.test.ts` "sends LIMIT 202"; 16 pass, 2 fail). GREEN after the fix: 18 pass, 0 fail. `bun run --cwd apps/api test`: 15566 pass, 13 fail; the 13 are the golden cases of `src/test/purchase/po/po.cancel-dialog.integration.test.ts` (new optional detail keys `revision_no`, `signed_document`, `split`, `pending_revision`; expected red until T73, plan N11), no other failure. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (arch 131 pass, 0 fail; tsc clean). `bun scripts/check-parity.ts`: exit 0, 0 error, 0 warn. `bun run --cwd apps/api typecheck:heap`: exit 0. The last line of `bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (15 changed files, 1 security scope(s))`. Refreshed after CODE review r1 a1-s2-F1 (`d64dd45dd0`, database paging of the worklist): RED 2 fail of 13 (the LIMIT and OFFSET statement, the search and sort case), GREEN `bun run --cwd apps/api test ./src/test/purchase/po/approval`: 79 pass, 0 fail; the five older approval test files: 70 pass, 0 fail; `typecheck:heap` exit 0; `check:conventions` 0 error. The last line of `bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (15 changed files, 1 security scope(s))`.
Status: PASS

Routes reviewed: 3 read routes, all `GET` under `/api/app/purchase/po`: `/:slug/signed-documents`, `/:slug/signed-documents/:document_slug/download`, `/:slug/approval-progress`; plus the changed `GET /approvals` and `GET /:slug`. Each new registration has `requireAnyPerm(...readPermissions)` as its first middleware, then `validate("param", …, 400)`. The approvals route keeps `requireAnyPerm(...approvePermissions)`.

## 🔴 Must fix

None.

## 🟡 Should fix

1. **`signed-document.service.ts` `listSignedDocuments` — list read without `take` (S22, D10, L203).**
   Risk: the data bound (100 revisions, 2 documents each) is enforced by the writer, not by the read.
   Status: fixed in `778c238307`. The read has `take: 2 × PURCHASE_ORDER_REVISION_MAX + 2` (202). The test checks that the SQL sends `LIMIT 202`.
2. **`po.service.ts` `listApprovals` — light read of the matching set without `take` (S22, D10).**
   Risk: the page is cut in memory because the sort key (submit time or `requested_at`) lives on two tables. An unbounded set costs memory per request.
   Status: first fixed in `778c238307` with a scan cap of 5000. CODE review r1 (a1-s2-F1) found that the cap could drop the oldest rows and make `total` wrong. Replaced in `d64dd45dd0`: one tagged-template `$queryRaw` unions the new POs and the waiting revisions, orders them, and cuts the page with `LIMIT` and `OFFSET` in the database; `total` is a `COUNT(*)` over the same set. The cap is gone. The search text is bound and its `%`, `_`, and `\` are escaped; the category and sort fragments are code constants.

## Info

3. **`approval-progress.shared.ts` — allocation read without `take` (S22).**
   Disposition: no fix. The read lists the allocations of one PO, bounded by its lines (one PO holds at most 100 lines, data.md → Bounds) and by the Work Orders per line. Rows collapse by source unit in memory. The read runs once per request after the read check.
4. **Download — `inline` content disposition (S19).**
   Disposition: no fix. The upload accepts only PDF, JPEG, and PNG by magic bytes; an inline view of these types runs no script. The URL lives for `S3_PRESIGNED_TTL_SEC`. The response holds `url` and `expires_at` only, no file key, bucket, or hash.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| BR4 document history, one active row, no storage fields (AC7) | `src/test/purchase/po/signed-document/signed-document.service.test.ts` |
| Read key of the PO category before any lookup (S05, AB4) | `signed-document.routes.test.ts`, `approval-progress.test.ts` |
| A document slug of another PO answers 404 (IDOR) | `signed-document.service.test.ts` (download) |
| BR4, BR19, BR21, BR26 detail fields, fixed query count (D09) | `src/test/purchase/po/po.detail-transaction-control.test.ts` |
| BR7, BR8 approval progress | `src/test/purchase/po/approval/approval-progress.test.ts` |
| BR21, BR23, BR25 worklist, `kind`, scope, SoD, AC41 | `src/test/purchase/po/approval/approvals-worklist.test.ts` (12 tests) |

## Coverage (owasp.md)

- Idempotency: n/a — the track adds reads only.
- Race conditions: n/a — no write; the worklist reads committed rows.
- N+1: not found — the worklist sends a fixed number of statements (test "the statements do not grow"). The detail test proves the same for the detail fields. The progress read sends a fixed number.
- A01 Access control / API1 / API5: not found — `requireAnyPerm` first on each route. The service checks the read key of the PO category before any lookup (AB4). The worklist filters by `supplierCategoryWhere` of the approve categories (S05). SoD rows stay listed with `viewer_can_decide` false, computed by `revisionViewerFlags`.
- A02 Misconfiguration / API8: not found — no CORS or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found — the pending read uses a tagged `Prisma.sql` with `Prisma.join`. The sort key comes from a `z.enum`.
- A06 Insecure design / API6: not found — abuse-case walk below.
- A07 Authentication / API2: n/a — no auth change.
- A08 Data integrity: n/a — no write.
- A09 Logging and alerting: not found — reads write no activity log and log no file name or key.
- A10 Exceptional conditions: not found — refusals are `NotFoundError` and the permission error with fixed messages.
- API3 Object properties: not found — mapped DTOs; the list rows hold no `file_key`, `sha256`, or `id` (test).
- API4 Resource consumption: found and fixed — F1, F2; see F3.
- API7 SSRF / API10 Third-party APIs: n/a — `presignUrl` signs locally, no outbound call.
- API9 Inventory: not found — three new read paths, listed above.

## ✅ Checked, no issue

- Authorization: three new routes gated with 401 and 403 tests; the worklist keeps its approve gate.
- SQL: no `$queryRawUnsafe`; one tagged template.
- Input: `validate("param"|"query", …, 400)`; `kind` is a `z.enum`; the query schema stays `.strict()`.
- Data exposure: the download response holds `url` and `expires_at` only.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /:slug/signed-documents | n/a — no body | ok — read | ok — 403 without a read key | ok — 403 for another category, before the lookup | n/a | n/a | n/a |
| GET …/:document_slug/download | ok — params validated | ok — a new URL per call, short life | ok — 403 | ok — a slug of another PO gives 404 | n/a | ok — old documents stay readable (BR4) | ok — type fixed at upload |
| GET /:slug/approval-progress | n/a | ok | ok — 403 | ok — category check | n/a | n/a | n/a |
| GET /approvals | ok — `kind`, `sort_by` are enums; `take` max 500 | ok | ok — empty page without an approve key | ok — approve categories only (S05) | n/a | ok — closed revisions never show (AC41) | n/a |

## Scan output

`bun run check:security -- --base 8bed03f2a6 --head HEAD`: `security-quality: PASS (15 changed files, 1 security scope(s))`.
