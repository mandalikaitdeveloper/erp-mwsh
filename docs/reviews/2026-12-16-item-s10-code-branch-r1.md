# CODE review branch r1 — item slice S10 Outlet on items

- Reviewed commit: `76ee219da` (branch `feature/item-s10-outlet`)
- Reviewer: Codex (Orca worker), model `gpt-6-luna`, effort `low`; run `run_c469f9a673d5`; detached review worktree `s10-review`
- Slices: W1 contract lock T4; W2 T16 removal, migration, parity fix; W3 cross-track integration at HEAD. The be and fe track code is covered by the closed track loops.
- Result: W1 APPROVED, W2 APPROVED, W3 REVISE (1 medium).

## Dispositions

| Slice | ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|---|
| W3 | F1 | medium | accepted (clarified) | The Codebase findings section is the discovery record of the code before S10, so its text stays; a lead paragraph now says so and points to the implemented rules |

## Raw replies

### CODE review: one documentation finding

```text
Verdict: REVISE
Summary: [Certain] Safety Stock response and frontend types align on ITEM_STATUS, and the moved stock screens use warehouse stock API paths. [Certain] The docs/module overview still reports the replaced FG status behavior as current, while detailed BR rows report the implemented item behavior.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/outlet/items/README.md:77-86
  evidence: The status claims the implemented code reads FG status and validates against FGStatusEnumSchema, defaults to ACTIVE + FAVOURITE, and offers 5 FG statuses. At README.md:152-155 and current code safety-stock.schema.ts:26,38-40 and safety-stock.service.ts:10-18, the implemented contract uses ITEM_STATUS and ACTIVE default with exactly three statuses.
  fix: Update the overview bullets to describe live FG Items, ItemStatus (ACTIVE, NEW_LAUNCHING, DISCONTINUE), ACTIVE default, and item category picker; remove stale claims about FGStatusEnumSchema and five FG statuses.

Coverage: Confirmed Safety Stock shared schema and API service use ItemStatus; web service parses shared response schemas and status options derive from ITEM_STATUS. Checked outlet stock screen route files and services for existing warehouse stock API paths, found no web calls to the removed outlet stock API, and confirmed sidebar and route guards use registered outlet permission keys. Compared README status overview with implemented BR status rows.
Limitations: Did not run tests or gates, as instructed; this was a read-only cross-track review.
```

### W2 code review approved

```text
Verdict: APPROVED
Summary: [Certain] W2 SQL removes only the exact legacy permission, retains all other array elements in order, and is idempotent. The migration timestamp 20261216180000 follows S7f's 20261205170727 grant, while contract registry, dependencies, levels, tests, and list-take references are removed consistently.

Findings:
- None.

Coverage: Reviewed W2 diff, permission catalog/dependencies/levels and tests, list-take contract test, role route test, migration SQL and migration test, S7f grant migration and test, parity allowlist rename, and searched active apps/shared source for removed key and contract references.
Limitations: Did not run tests or gates as instructed; no live database migration execution was performed.
```

### T4 contract review approved

```text
Verdict: APPROVED
Summary: [Certain] T4 changes Safety Stock status query, echo, and row status schemas to the item status contract and sets the documented ACTIVE default. No open high or medium findings were found.

Findings:
- None.

Coverage: Reviewed the T4 schema and test diff, BR5/AC8 and API contract rule, ITEM_STATUS values, and HEAD consumers in API and web. Confirmed query validation, response echo, detail and summary DTOs use the updated status values.
Limitations: Did not run tests or gates, as instructed.
```

