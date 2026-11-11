# Bulk FG status whole-branch code review, round 1

Reviewed commit `afa9a2126f20487e3e7a08a060c879bf53e6c57e` against `1886f392`.

Reviewer Claude Code 2.1.310, Opus, high effort.

Verdict: APPROVED

Summary: [Certain] I found no open high or medium finding in the whole-branch diff `origin/main 1886f392..afa9a212`. The PATCH method, path, and permission match across the route, the web service, docs, and Postman. The shared request and blocker contract is the only wire definition, and the service keeps the selected-only, all-or-nothing, Prodev-safe write under the shared lock order. The latest-main Discontinue exclusion still works with the bulk action. I found one new low test gap. Full final verification on the merge head is still pending and is not covered by this approval.

Findings:
- id: F1
  severity: low
  rule: T02, README AB2
  path: apps/api/src/test/inventory/fg/fg.routes.test.ts:293-303 (diff lines 293-303)
  evidence: `docs/modules/inventory/fg/README.md` AB2 lists "too many slugs" → 422 and names "Shared schema and route validation" as its test. The route `test.each` covers only `status: "UNKNOWN"` and an extra `updated_by` field. The 501-slug and empty-array cases appear only in `packages/shared/src/inventory/fg/fg.schema.test.ts:1833-1836`. The route uses the same schema through `validate("json", RequestFGBulkStatusSchema)` (`fg.route.ts:106`), so the real risk is close to zero.
  fix: Optional. Add `{ ...validBody, slugs: Array.from({ length: 501 }, (_, i) => \`s-${i}\`) }` to the route `test.each`. Or change the AB2 Test column to "Shared schema; route validates with the same schema".

Coverage:
- Files: I read the whole diff in /tmp/erp-fg-status-code.Z1Eerl6g/whole-r1.diff (30 files, 1913 lines). The deleted `apps/web/src/test/hooks/use-table-report-selection.test.tsx` counts as a move: its single test is copied unchanged into `use.table-report-selection.test.tsx:976-988`. At head I also read:
  - `fg.route.ts`, the backend `fg.schema.ts` (`export *` from `@erp/shared`), `fg.service.ts:505-554`, `prodev-member.shared.ts`, `lib/errors.ts` (`ConflictError(message, code, details)`), and `inventory.route.ts`.
  - The `FinishGood` and `LoggingActivity` Prisma models, and the shared `fg.schema.ts:60-170`.
  - Web: `index.tsx:40-300`, `use-table-report-selection.ts`, `use.fg.ts:300-358`, and the Postman variables.
  - Plan, both security evidence files, the CODE be-r2 record, and the CODE fe-r1 record.
- Method, path, permission [Certain]: these four places agree:
  - Route: `PATCH /bulk/status` → `requirePerm(PERMISSIONS.inventory.fgWrite)` → `bodyLimit` 512 KiB → strict `validate("json")` (`fg.route.ts:99-108`). It is mounted at `/fg` (`inventory.route.ts:9`). It has two segments, so `/:slug` (`:138`) cannot shadow it.
  - Web service: `${BASE}/bulk/status` with `PATCH` (diff 824-825). The test asserts the exact call `["/inventory/fg/bulk/status", { method: "PATCH", json }]`.
  - Docs: api.md:5.
  - Postman: `{{base_url}}/api/app/inventory/fg/bulk/status`. `fg_slug`, `base_url`, and `access_token` exist as collection variables (`postman_collection.json:9,14,93`). The description lists 200, 401, 403, 409, 413, and 422.
- Shared request and blocker details [Certain]: slug max 150 matches `slug VarChar(150)`, and blocker `code` max 100 matches `code VarChar(100)` (`schema.prisma:380-381`), so a valid stored code cannot fail the client `safeParse`. The discriminated union forces `code: null` for UNAVAILABLE and a string for PRODEV_OPEN_MEMBER, and the service emits exactly that (diff 194-196). `changed_count` max 500 holds because the service deduplicates before it counts. The web parses with `FGBulkStatusBlockedDetailsSchema` only after it checks 409 and the shared code (diff 873-882). There is no local mirror.
- Selected-only behavior [Certain]:
  - The service writes `updateMany where id IN changingIds`, and only locked, live, requested rows with a different status are in that list.
  - The tests show that unselected and same-status rows keep their status and metadata (`toEqual` on the whole row).
  - The web sends `selection.selectedIds`, and those IDs are slugs because `getRowId={(row) => row.slug}` (`index.tsx:288`). The slugs are captured when the dialog opens. The test checks the exact cross-page payload `["fg-1","fg-2"]`.
  - The Others buttons still send only the current page (`index.tsx:80`), as ui.md describes.
- Transaction and Prodev protection [Certain]:
  - One `$transaction` does the work. `lockLiveFGsBySlug` locks with `ORDER BY id FOR UPDATE`, the same order as Prodev `lockFgs` (`prodev.lock.shared.ts:53`).
  - Then one batched `findOpenProdevMemberFgIds` covers only the changing rows. That matches single `changeStatus`, which checks only when `locked.status !== status` (`fg.service.ts:519`).
  - All blockers are collected before any write, the 409 rolls back the batch, and there is one `updateMany`.
  - Tests cover mixed blockers, an unchanged protected member allowed, overlapping batches, and Prodev create racing both single and bulk modes.
  - Not in scope: the FG sheet sync does not mirror status. Single `changeStatus` does not enqueue it either, so the bulk path matches.
- Latest-main merge and the Discontinue exclusion [Certain]:
  - `toParams` forwards `exclude_status` (diff 816), and `useInventoryFGTableState` sets it to `DISCONTINUE` when there is no status filter (`use.fg.ts:329`).
  - The selection fingerprint takes `table.queryParams` (`index.tsx:46`), so switching between Discontinue, Trash, and the main view resets the selection.
  - The bulk action is hidden only in Trash (`index.tsx:214`), so Discontinue mode can bulk-change rows back.
  - After a change to DISCONTINUE, the rows drop out of the main view on invalidate, and `clearSelectionIfCurrent` clears the submitted snapshot. No row the user did not check stays hidden in the selection.
  - The plan ledger records the merge at 1886f392 (plan:1736). That matches the stated current origin/main.
- Activity log [Certain]: one `logActivity("UPDATE")` runs after success. The longest description is about 212 characters (NEW_LAUNCHING, 500, and a 150-character slug), which fits `VarChar(255)`. The actor comes from the session, and a forged `updated_by` returns 422.
- Docs parity [Certain]: README B1–B5, AC1–AC5, and AB1–AB6, plus api.md, flow.md, ui.md, the PRD row, the modules index, and the UIT file, agree with the code. The only gap is F1. The ui.md wireframe "@primary" mismatch is known FE low F4 and is not reopened.

Coverage (owasp.md):
- Idempotency: n/a. This is a master-data status assignment, not stock, money, or a document. Replay gives `changed_count: 0` with no write (service test, diff 376-378). The client guards against a double submit.
- Race conditions: not found. Checked the shared ID-order lock, the membership check under lock, the single conditional write, the overlap test `[0, 2]`, and the Prodev race in both single and bulk modes.
- N+1: not found. One lock query, at most one membership query, and one `updateMany`. The blocker loop is in memory over a `Map`. The web makes one PATCH, and the test asserts the exact call.
- A01 Access control / API1 / API5 / API7: not found. `requirePerm(fgWrite)` runs before the body is parsed. The 401 and reader-403 route tests leave the row unchanged. The web `<Can fgWrite>` gate is UX only.
- A02 Misconfiguration / API8: not found. The 512 KiB `bodyLimit` returns 413 (tested). The transaction has `maxWait` 5 s and `timeout` 15 s. Auth and CORS are unchanged.
- A03 Supply chain: n/a. The diff adds no dependency.
- A04 Cryptography: n/a.
- A05 Injection: not found. `Prisma.sql` with `Prisma.join` binds the slugs. Slugs containing NUL or only whitespace are rejected. React renders codes and slugs as text.
- A06 Insecure design / API6: not found. The server derives eligibility under lock, and any blocker rejects the whole batch.
- A07 Authentication / API2: not found. The route sits under the authenticated application router, and the no-token test returns 401.
- A08 Data integrity: not found. `updated_by` comes from the session, and `@updatedAt` advances through `updateMany` (asserted). The client cannot set actor fields because the schema is strict.
- A09 Logging and alerting: not found. Each success writes one bounded entry with the validated status, the count, and the first changed slug from the database.
- A10 Exceptional conditions: not found on the backend. A 409 uses the standard envelope with parseable details. On the frontend, F1 and F2 are known lows and were deferred by the user. I did not reopen them.
- API3 Object properties: not found. A success returns only `changed_count`, and blockers return only the requested slug, a nullable code, and a reason.
- API4 Resource consumption: not found. Limits: 500 slugs, 150 characters per slug, a 512 KiB body, a bounded blocker list, and the transaction timeout.
- API9 Inventory: not found. The route, api.md, Postman, and the web service all name the same method, path, and permission.
- API10 Third-party APIs: n/a. The transaction makes no outbound call.

Limitations:
- I used only Read, Grep, and Glob, and I ran no tests, typecheck, gates, `check:parity`, `check:security`, or `postman:validate`. The author reports 492 API tests, 23 FG logic tests, 11 FG UI tests, web typecheck, parity, and security as passing, but I did not see that output. Plan:1680 requires `backend-verify` and `frontend-verify` on the merge head, and that run is still pending. This approval does not replace it.
- `whole-r1-files.txt` lists 30 files. It does not list `docs/reviews/2026-11-11-fg-bulk-status-*.md`, although those files exist in the worktree and the ledger cites them. Either the author left the review records out of the diff, or they are already on main. I could not check which without `git`. That does not change the code verdict. If `check:security` fails, check first that the security evidence files are committed on the branch.
- I did not open the CodeGraph index or `review-lessons.md`. I did not check line by line how Prodev `lockFgs` interleaves with a running bulk call. I relied on the matching `ORDER BY id` and the race test, as the be-r2 review did.
- The browser UIT (U-01 to U-05) was not run, because the user chose automated tests only. Visual wrapping, focus order, and contrast are not checked.
- The five known FE lows (F1–F5 in code-fe-r1) are out of scope as instructed.

---

Kesimpulan: tidak ada temuan high atau medium, jadi branch ini boleh lanjut ke verifikasi akhir (`backend-verify` dan `frontend-verify` di merge head) sebelum PR. F1 opsional: satu test route untuk 501 slug, atau ubah kolom Test di AB2.

## Disposition

The request-size cases are covered in the shared schema suite. The route uses that schema directly. F1 is a low coverage note and does not block the PR.
