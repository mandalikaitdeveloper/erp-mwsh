# CODE review r1 — SOP gate gaps (whole branch)

Stage: CODE · Round: 1 · Reviewed commit: `09a700f37` · Base: `de30ccbe7` (origin/staging)
Reviewer: codex:gpt-6-luna, effort medium (user choice at the Plan stop, 2026-12-08)
Builder: claude:opus-5.5 (apps/api, scripts), claude:sonnet-5.5 (apps/web)
Transport: Orca workers in the detached review worktree `/tmp/sop-audit/review`; slice F reran on the `cli` row (`codex exec -s read-only`, saved diff) after two Orca stops without reading (L343).
Prompt: `.agents/prompt-review.md`, specs `/tmp/sop-audit/specs/r1-{A..F}.txt`.

## Slices and verdicts

| Slice | Files | Verdict | Notes |
|---|---|---|---|
| A | S1 checker + baseline, R002, BSEC005, worker, queue | REVISE | A-F1 |
| B | bulk FG slugs, RM issuance decimals, retired migration tests, document list tie-breaks | APPROVED | first reply REVISE (B-F1) with partial coverage; after the follow-up the reviewer withdrew B-F1 on the 16d6fad77 evidence |
| C | nine list services + `list-tie-break.test.ts` | APPROVED | first reply BLOCKED (unread); follow-up completed |
| D | F002 checker + baseline, stock query keys, invalidation hooks | REVISE | first reply BLOCKED (unread); follow-up found D-F1 |
| E | hook invalidation tests | APPROVED | – |
| F | amend charges, FG issuance route | REVISE | two Orca stops without reading; `cli` rerun found F-F1 |

## Findings and dispositions

### A-F1 (medium, R002) `apps/api/scripts/conventions/r002-log-activity.ts:86`
For a factory call handler (`executeHandler("FG")`) R002 read the whole factory body, not the function the factory returns: a `logActivity` call elsewhere in the factory passed, and a factory that returns a named handler failed.
Disposition: **accepted, fixed** in `687891b3e`. R002 follows the returned function (inline or a named declaration) and reports any other shape as unresolved. RED: two new fixtures failed (`r002.test.ts`), GREEN: 11 pass; `check:conventions` 0 error.

### B-F1 (medium, T08 as cited) `apps/api/src/test/migration/purchase-index-plans.test.ts`
Deleting the three skipped tests removes coverage.
Disposition: **rejected, withdrawn by the reviewer**. `openLinesCte` threw `"PO Open SQL was retired"`, and `git show 16d6fad77 --stat` removes the open-lines and open-by-rm services; the tests could never run, and T05 forbids `.skip`.

### D-F1 (medium, FD10) `apps/web/scripts/conventions/f002-mutation-hook-naming.ts:54`
A local helper hook that calls a `use*Mutation` wrapper, called from an exported hook with another name, passes F002.
Disposition: **accepted**; fix dispatched to the fe executor (claude:sonnet-5.5): follow local `use*` helpers transitively within the file, with a nested-wrapper fixture first.

### F-F1 (low, FD04) `apps/web/src/app/(application)/inventory/issuance/fg/index.tsx:20`
The strict shared schema in `validateSearch` sends a URL with an unknown key to the route error page.
Disposition: **rejected**. FD04 prescribes `validateSearch: (search) => QueryXSchema.parse(search)` with the shared query schema, and the route follows it verbatim; the RM issuance route is identical (`inventory/issuance/rm/index.tsx:32`); the strictness is a property of the shared contract. The FD04 clause "return every known key, `undefined` when invalid" comes from L324 (a parent route that merges the raw search). The two readings of FD04 go to the plan's `## Deferred` as a rule-text decision. SEC-FE-1 records the same behavior.

## Candidate lessons

- Orca Codex reviewers ended 3 of 6 first turns without reading (BLOCKED or partial); a follow-up "continue to completion" message recovered two, and the `cli` row recovered the third. Existing lessons L004 and L343 cover it; no new lesson.
- A-F1 refines the T1 gate fix under L513 (read every shape); no new lesson.
