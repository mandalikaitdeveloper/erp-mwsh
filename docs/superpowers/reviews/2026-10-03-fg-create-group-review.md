# FG create grouping final review

Historical scope: shared assignment commit `14fac75b` and implemented inventory FG service/controller/routes/helper and FE consumers in `bf4fcd73`; Create FG, complete builder, fixed footer and consolidated index toolbar. Reviews: backend-security-review, frontend-security-review, backend-code-review, frontend-code-review; RBAC and type safety applied. Later hardening commit `e4d43f70` is not implicitly covered by these historical test counts or review conclusions; fresh continuation evidence is in `docs/testing/fg-builder-uit.md`.

## Backend Code Review Summary

✅ No issues found.

Evidence: R001 generated transaction/group payload types; canonical shared input and snapshot schemas. R003 assignment, CAS, membership and history use the caller's inventory transaction. R007 surrounding create service maps Prisma uniqueness errors; invariant reads occur after group CAS/new FG creation inside the transaction. No externally supplied record is dereferenced without validation. No cross-feature service imports or raw SQL. R002/R004 activity log and sendSuccess remain after success; R006 route exports and explicit requirePerm remain. Conditional forecast read/settings validated before service call, non-system negative tests for each missing key. PATCH excludes creation-only assignment and rejects it before mutation. Ineligible/cross-group source and late builder failure roll back; concurrency test permits one same-version attachment.

## Frontend Code Review

No issues found.

Evidence: F001/F005/F007 shared enum and DTO, no casts/mirrors/coercion in added production code. FS1 uses Settings hooks/query keys, no cross-feature service. Existing index/builder route guards retained, all create/tools controls FG-write gated; grouping mounts only with both permissions, tested without Settings reads for missing permissions. F003 components under 400 lines. Role/group changes clear mirror source; explicit group reload updates version, preserves current group selection and avoids an asynchronous overwrite after group change. Field errors and 409 return to Forecast. Cache invalidation includes Settings/history/FG/others/RM data and preserves RM run polling. No credential storage, untrusted HTML, user-driven redirect or new public secret. Literal internal links and existing safe Sheet link reused.

UI: Poppins/semantic tokens/shadcn; full-width mobile layout; fixed footer respects shell sidebar and reserved bottom space. Create action split button uses Radix menu; Print/Export retain column pickers. Final index search/filter/results/tools/Trash share one bordered panel inside the table Card. Latest consolidation UIT skipped per user; earlier grouping/component matrix passed at both viewports.

## Verification

- Shared gate: 359 pass; contract committed first.
- API gate: 21 architecture tests pass/typecheck pass; full regression 2400 pass; final scoped grouping/PATCH suite 20 pass, 67 assertions.
- Web gate: 790 logic tests pass; UI suite 677 pass; expanded grouping/pagination/error/permission suite 9 pass afterward; web build and final check/typecheck pass.
- Worktree security scan PASS; Postman JSON valid; diff whitespace check passes.
- Grouping browser fixture: 14 prepared captures pass, no page/console errors. This is component evidence, not authenticated E2E. Latest toolbar consolidation: additional UIT skipped at explicit user request. TestSprite skipped — not requested.

Resolved during review: missing conditional permission guards; create-only field allowed by update schema; incomplete forecast cache invalidation; mobile split-button arrow spacing; potential stale reload overwriting a newly selected group. No outstanding blocking findings in this scope.
