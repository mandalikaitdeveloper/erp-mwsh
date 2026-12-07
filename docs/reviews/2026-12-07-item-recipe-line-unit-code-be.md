# CODE review — item recipe line unit (F1), track be

Reviewer: Codex `gpt-6-luna`, effort medium (start bundle 2026-12-07). Builder: Claude Code `claude:sonnet` worker. Base `c002fcb49`.

| Round | Commit | Transport | Slice | Verdict | Findings | Disposition |
|---|---|---|---|---|---|---|
| 1 | `59618020f` | orca | A, B, C | BLOCKED (A, C), no verdict (B) | – | The Orca reviewers stopped on truncated output; rerun on the `cli` row with saved diffs, same model and effort (L343) |
| 1 | `59618020f` | cli | A — save, read, list, lookup | REVISE | F1 medium: `recipe-report.shared.ts:139-148` returns an empty cell for a stored line unit outside its conversion; flow.md F1 → Reads requires an internal error | Accepted; fixed in `ba3fe3548` (plain Error as the T8 reads, 500, test with a corrupted line) |
| 1 | `59618020f` | cli | B — import and report | BLOCKED (partial coverage) | the same F1 | Coverage of the import tests and the fixture moved to round 2 |
| 1 | `59618020f` | cli | C — guards, ratio wrapper, races | REVISE | the same F1 | As above |
| 2 | `ba3fe3548` | cli | delta + slice B tests | APPROVED | none | – |

Candidate lesson: none new. The Orca truncation case is L343; the `</dev/null` start is L499.
