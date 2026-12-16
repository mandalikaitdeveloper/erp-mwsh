# DESIGN review r2 — item s11 integration

Reviewer: codex:gpt-6-luna medium, Orca run `run_09835bba8f52`. Reviewed commit: `87a823852`. Fix commit: `ca6244af6`.

| Slice | Dispatch | Verdict |
|---|---|---|
| A (delta) | `ctx_ae43cf8b6550` | REVISE; confirms A-F1..A-F4 and B-F1..B-F3 fixed |
| B (coverage completion) | `ctx_98794f253c8a` | REVISE without a finding: output truncated (treated as BLOCKED, L004); rerun in r3 with one file per command |

| Finding | Severity | Disposition | Evidence |
|---|---|---|---|
| A-r2-F1 ledger inserts the context group and collapses same-key entries | high | rejected in part | Steps are per change and chained per key (`item-stock-ledger.ts:657-682`: `before` reads the row that the previous change updated, `steps.set(change, …)`). The insert group is the planned change (flow.md Ledger change 2). flow.md item 3 now states this with the line range |
