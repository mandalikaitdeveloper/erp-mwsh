# DESIGN review r2 — item slice S10 Outlet on items

- Reviewed commit: `74c8084af` (delta `87d54413f..74c8084af`)
- Reviewer: Codex (Orca worker), model `gpt-6-luna`, effort `low`; dispatch `ctx_15b6d6195a9d`, run `run_fe3431f1f47c`
- Result: REVISE (1 medium). Every accepted r1 finding fixed; every r1 rejection confirmed by the reviewer.

## Dispositions

| ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|
| F1 | medium | rejected in substance, text clarified | The grid lookup reads items in Trash: README BR3 ("also when the item is in Trash"), data.md → Lookup rules ("Grid names … Trash included"), and today `view.service.ts:22` has no `deleted_at` filter (the reviewer quotes it). So the name stays. flow.md now says why, and the claim "No data is lost or wrong" is replaced by a narrower statement |

## Raw reply

```text
Verdict: REVISE
Summary: [Certain] Accepted r1 findings are fixed, and the rejected findings’ evidence remains valid. One new medium finding remains: the described Trash race incorrectly says the grid still shows the item name.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/outlet/items/flow.md:25-27
  evidence: The text says that after an item moves to Trash between execute’s lookup and file write, “the grid still shows its name (BR3).” But the grid’s product name comes from a subsequent lookup, and the cited existing implementation queries finishGood by code without a  predicate (). With the planned item migration, if Trash removes the item from the grid lookup, the code remains in the JSON file but its product name will be null, not displayed. The race therefore changes the grid result; “No data is lost or wrong” overstates the guarantee.
  fix: Describe the outcome according to the planned grid lookup: either explicitly preserve trashed-item names and document the lookup semantics, or state that the stored row remains but its name may become null after Trash; remove the blanket correctness claim.

Coverage: Compared the requested docs delta against r1 accepted/rejected dispositions; verified API route paths and outlet query filter, integration mount and scope, S7f migration test boundary, item category lookup cap/search, existing upload locks and lookup batching, current grid name lookup, and diff whitespace.
Limitations: Read-only review; no tests or gates run per instruction. Reviewed the target delta only and raised no outside-delta findings.
```
