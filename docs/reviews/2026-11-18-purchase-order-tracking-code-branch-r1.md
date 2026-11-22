# Purchase Order Tracking integrated branch CODE review, round 1

- Stage: CODE branch, scope-limited (integration delta after the approved tracks)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, read-only sandbox
- Author: Codex coordinator (merges, `c8e7b2902`, `cd69b5a8b`), Claude Opus coordinator (merge `f118efde8`), Claude Sonnet contract worker (`6052f8ef0`)
- Reviewed head: `6052f8ef0`
- Prompt: `/tmp/purchase-tracking/branch-r1/prompt.md` (slice B); inputs are pinned diffs and file copies in the same folder
- Output: `/tmp/purchase-tracking/branch-r1/out.md` (exit 0). A first launch exited 1 before review: Codex refused a non-git cwd without `--skip-git-repo-check`

## Scope

| Input | Content |
|---|---|
| Remerge-diffs of `1f2150858`, `2c0624b95`, `7710eff79`, `14b665aa0`, `f118efde8` | Conflict resolutions, docs and `routeTree.gen.ts` excluded |
| `c8e7b2902` | PO candidate test mock keeps the real api module exports |
| `cd69b5a8b` | Auth bootstrap reads use the current TanStack Query 5 API |
| `f118efde8..6052f8ef0` | Migration renamed to `20261119160000_purchase_order_tracking` after main's `20261119041503` (L138) |

## Verdict

`APPROVED`. The reviewer found no issue.

## Checks the reviewer confirmed

- The merge resolutions keep both sidebar entries and their permission gates.
- The candidate mock keeps the real API exports and hides no failure.
- The auth bootstrap keeps cache-first reads and fetches on a cache miss. `staleTime: "static"` keeps cached data fresh.
- The migration SQL is unchanged. No input names the old migration outside the rename diff.

## Approval table

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| FE track (fix-only) | r20 | `6052f8ef0` | none |
| Integration delta | branch r1 | `6052f8ef0` | none |

## Candidate lessons

- None. L138 covers the migration order. The `--skip-git-repo-check` launch error was a one-step slip.
