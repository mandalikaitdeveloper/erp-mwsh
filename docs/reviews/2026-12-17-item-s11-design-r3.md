# DESIGN review r3 — item s11 integration

Reviewer: codex:gpt-6-luna medium. Reviewed commit: `ca6244af6`. Fix commit: `9414abfbd`.

| Slice | Transport | Verdict |
|---|---|---|
| A (r2 delta) | Orca `ctx_c9fa232c3601` | APPROVED |
| B (coverage) | Orca `ctx_b2e440487d35`, follow-up `ctx_0cf3180fa546` | BLOCKED twice (stopped after 1–2 files); rerun on the `cli` reviewer row as B1 and B2 (L343) |
| B1 (catalog, outlet stock) | cli `codex exec -s read-only` | REVISE |
| B2 (BR16 guard) | cli `codex exec -s read-only` | APPROVED |

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| B1-F1 FG cursor schema not named; outlet catalog shares the old schema | medium | accepted | api.md names the FG cursor schema, encoder, types, and the new feed query schema; outlet catalog unchanged |
| B1-F2 `status` filter attributed to the feed | low | accepted | api.md limits it to `/page` |
| B2-F1 preview 200 and worker FAILED not verifiable from the routes | low | no design change | Behavior is a design decision (BR16, AC25); T11 tests prove it; CODE review checks it |

Candidate lesson: an Orca Codex reviewer at effort medium stopped three times on a 9-file coverage slice; the cli row finished both halves (L343 already covers it; no new lesson).
