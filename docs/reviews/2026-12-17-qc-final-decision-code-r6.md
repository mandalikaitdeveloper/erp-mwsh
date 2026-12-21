# CODE review r6: the fixes of r5 and the rename to `packing_lines`

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`)
Reviewed commit: 17bf11441 · Delta base: c1086261e
Verdict: REVISE. F2 and F4 of r5 are closed. The rename is complete.

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | A reopened uncertain attempt marks an item that is newer than the attempt as "tidak datang" | Fixed: the dialog never sets the mark by itself. UI test |
| F3 | medium | The service accepts contents with three decimals, and the database rounds them | Fixed: the service checks each line with the shared schema. API test |
| F5 | medium | After a reload removes an item, its errors show on the next item | Fixed: the row errors go away when the rows change. UI test |
| F6 | medium | An item that is removed and comes back keeps its old destination | Fixed: a new row takes the stored destination. UI test |

Each test failed before its fix.
