# Purchase Order Tracking integrated branch CODE review, round 3

- Stage: CODE branch, fix-only (QA finding Q4, FE security finding 6)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, read-only sandbox
- Author: Claude Sonnet FE worker
- Delta: `11aa27d02..f6f8fa86f` (fix `11e036b8e`, evidence `f6f8fa86f`)
- Prompt: `/tmp/purchase-tracking/branch-r3/prompt.md`; inputs pinned from `f6f8fa86f`
- Output: `/tmp/purchase-tracking/branch-r3/out.md` (exit 0)

## Change

The detail and shipment routes passed the router-parsed search as `listSearch`. A hand-written `?search=1e3` became `1000` on the way back to the list. The new feature hook `useTrackingListSearch` applies `withRawSearch`, the rule the list already uses.

## Test evidence

- RED: the new test failed with a TypeError before the hook existed.
- Mutation (L009): the hook body set to `return parsed;` failed with `expected '1000' to be '1e3'`, 1 failed and 1 passed. After the restore, 2 of 2 pass.

## Verdict

`APPROVED`. The reviewer found no issue. It confirmed bare, JSON-quoted and absent `search`, stable identity through `useMemo`, unconditional hook calls, thin routes, and an honest evidence update.

## Approval table

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| Sidebar fix | branch r2 | `157a5a79b` | none in its files |
| Q4 fix | branch r3 | `f6f8fa86f` | none |
