# CODE review r5: boxes at Terima Fisik (T13, T14) and the open fix of r4

Reviewer: codex:gpt-6.3-astra, effort high (`codex exec -s read-only`)
Reviewed commit: c1086261e · Delta base: 85a5a2dd0, plus the fix of r4 (`defectsOf`)
Verdict: REVISE. The fix of F5 (r4) is closed.

## Findings and dispositions

| Id | Severity | Finding | Disposition |
|---|---|---|---|
| F1 | high | An item that another user adds while Terima Fisik is open has no form row. The save then skips it without "Item ini tidak datang" | Fixed: the rows follow the items after a reload. UI test |
| F2 | medium | Contents of 1e21 crash the total and answer 500 | Fixed: the total is checked only for readable lines, so the answer is 422. Shared test |
| F3 | medium | The service stores lines with another total than `received_qty` when a caller skips the request schema | Fixed: the service checks the total first. API test |
| F4 | low | A total above 1.000.000.000 stops the save without a message | Fixed: the message shows at the boxes. UI test |

Each test failed before its fix. After this round the field was renamed to `packing_lines`, because the user named the Packing List as the source.
