# Purchase Order Tracking integrated branch CODE review, round 4

- Stage: CODE branch, fix-only (QA findings Q6 and Q7)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, read-only sandbox
- Authors: Claude Sonnet FE worker (`d29a06ceb`), Claude Opus coordinator (module docs `0a4b64d66`), Claude Sonnet BE worker (`39528d7b7`)
- Delta: `4a9fe101a..39528d7b7`
- Prompt: `/tmp/purchase-tracking/branch-r4/prompt.md`; inputs pinned from `39528d7b7`
- Output: `/tmp/purchase-tracking/branch-r4/out.md` (exit 0)

## Changes

- Q6: the list loader passes `cause === "stay"` as `keepPage` to `loadTrackingRoute`. A temporary failure after a filter or search change keeps the page; the list shows "Daftar PO gagal dimuat" with retry. Terminal errors and an earlier denial still reach the route error. The first load keeps the route error.
- Q7: user decision 2026-11-20. A cancelled PO shows 0 excess shipped quantity on items and unit totals. BR17 clarified, AC43 added.

## Test evidence

- Q6: RED `expected 'error' to be 'success'`; mutation with the source reverted, 1 failed; 266 logic and 184 UI pass.
- Q7: RED excess 1000 where 0 was expected; mutation with the source reverted, AC43 failed; 135 tracking tests pass.

## Verdict

`APPROVED`. The reviewer found no issue. It confirmed that `stay` reloads (including invalidation and focus refetch) cannot show another identity's rows or data after a denial, because keys carry the scope and no placeholder data exists. It could not see the Prisma schema; the coordinator checked that `CANCELLED` is a `PurchaseOrderStatus` value (`apps/api/prisma/schema.prisma`), and the field type `TrackingStatus` makes a typo a type error.

## Approval table

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| Q4 fix | branch r3 | `f6f8fa86f` | none in its files |
| Q6, Q7, BR17 and AC43 | branch r4 | `39528d7b7` | none |
