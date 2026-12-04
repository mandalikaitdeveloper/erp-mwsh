# Item purchase data (S2) — CODE review be r1

Reviewed commit: 48b524eed (diff 658f2c572..48b524eed -- apps/api)
Reviewer: codex gpt-6-luna, effort medium. Orca 1.4.279 workers for B1b, B3a, B3b; B1a, B2a, B2b failed twice on Orca (truncated reads, one session without shell) and ran on the cli reviewer row `codex exec -s read-only` (Codex 0.172.0, L343).
Review worktree: detached at 48b524eed; `git status --short` empty before and after.

## Slice B1a (cli)

Verdict: REVISE
Summary: The shared supplier helper has a D09 query inside a row loop. Concurrent saves that create the same inline supplier can also return an unhandled unique-constraint error instead of the stale-version response required by AB2.

Findings:
- id: B1a-1
  severity: medium
  rule: D09
  path: apps/api/src/modules/application/item/shared/item-supplier.shared.ts:170-179
  evidence: `resolveItemSuppliers` awaits `getOrCreateSupplier` inside the loop. Each inline supplier can trigger multiple database queries. The contract caps a request at five rows, but D09 prohibits queries inside row loops.
  fix: Batch-resolve inline supplier names and create the missing suppliers without querying once per row.

- id: B1a-2
  severity: medium
  rule: E03
  path: apps/api/src/modules/application/item/shared/item-supplier.shared.ts:131-141
  evidence: Two concurrent edits can both find the same inline supplier name missing, then race to create its unique slug. The losing insert raises P2002. `updateItem` does not retry this supplier-slug race, so that edit can return a server error instead of the 409 `STALE_VERSION` required by AB2.
  fix: Retry the update transaction on the supplier slug unique conflict so it re-resolves the supplier and checks the item version.

Coverage: Read the backend rules in AGENTS.md; purchase README business rules, acceptance criteria, and abuse cases; purchase data.md and flow.md; plan notes N4–N7; the D09 rule and backend code review, security review, and auth guidance. Read both assigned helper files in full and their per-file diffs. Checked the supplier access mapping, row replacement, supplier lock order, and update logging behavior.
Limitations: Did not open tests or run tests or gates, as instructed. Did not review code outside the B1a slice except the `updateItem` transaction path needed to confirm the supplier race scenario.

## Slice B2a (cli)

Verdict: APPROVED  
Summary: [Certain] No high or medium findings in slice B2a. The bulk route has explicit authorization, validated bounded input, transactional locking, all-or-nothing checks, and activity logging.

Findings: None

Coverage: Read the six requested source files in full; `item-plan-purchase.test.ts`, `fg/routes.test.ts`, and `rm/routes.test.ts`; the bulk request schema’s unique-ID constraint; AGENTS.md backend rules; backend-dev-flow rules; backend-code-review, backend-security-review, and backend-auth checklists; purchase README business rules, acceptance criteria, and abuse cases; api.md, data.md, flow.md; plan tasks T7–T10 and notes N4–N7; security evidence. Checked permissions, activity logging, contract alignment, idempotency scope, race behavior, lock order, and N+1 risk.

Limitations: Tests and gates were not run, as instructed. I relied on the supplied security evidence and did not rerun its scan.

## Slice B2b (cli)

Verdict: APPROVED  
Summary: [Certain] No high or medium findings in slice B2b. The bulk route tests cover authorization, batch refusal, cross-type IDs, the supplier-row conflict, and the held-lock race.

Findings:
- None.

Coverage: Read all three slice test files in full; checked the purchase module README, API, data, and flow docs; reviewed plan tasks T7–T10 and notes N4–N7; checked relevant backend rules and code-review, security-review, and auth checklists. Inspected the bulk service and FG/RM route registrations for test alignment. Considered S11 applicability, the AB3/D14 race scenario, and N+1 relevance.

Limitations: Did not run tests or gates, as instructed. The review is limited to slice B2b and the specified requirements.

## Slice B1b (Orca ctx_9c5354fc3c7f)

Verdict: APPROVED
Summary: [Certain] The B1b implementation and its write tests show no high or medium findings. The reviewed update uses a transaction and item row lock with version validation; supplier row writes remain atomic with item changes.

Findings:
- None.

Coverage: apps/api/src/modules/application/item/shared/item.shared.ts (full); apps/api/src/test/item/purchase/item-supplier.write.test.ts (full); create/update transaction behavior, BR6/BR8, hidden supplier handling, inline fragrance resolution, version conflicts, parallel edits, held-lock race, activity logging, and RM contract rejection.
Limitations: The required AGENTS.md sections and module docs/rules/checklists were not read in this pass; therefore this is not a complete review against those sources. Tests and gates were not run, as instructed.

## Slice B3a (Orca ctx_df805effc661)

Verdict: APPROVED. I reviewed the B3a files and their relevant lifecycle, retention, and report behavior; I found no high or medium findings. No implementation changes were made, and no tests or gates were run as instructed.

## Slice B3b (Orca ctx_5c189151581c)

Verdict: APPROVED. Reviewed the three assigned test files in full; the tests cover supplier visibility/search, FG planning filters, cross-type IDs, and bounded query counts. No findings; no tests or gates were run as instructed.

## Dispositions

- B1a-1 (medium, D09): **rejected with evidence.** The approved design keeps one call per NEW inline supplier (`docs/modules/item/purchase/flow.md` → Edit with supplier rows, step 1; DESIGN review r2 APPROVED), the same as `apps/api/src/modules/application/inventory/shared/rm-write.shared.ts:69`. The contract bounds a request at 5 rows (`RequestItemSuppliersSchema`); it is not a query per data row.
- B1a-2 (medium, E03/D13): **accepted.** Two parallel edits that create the same new inline supplier race on the unique slug. Fix dispatch to the be owner.
- Earlier attempts (all BLOCKED, unread): Orca ctx_26114813765f, ctx_5f978b7285d2, ctx_60102fd2b9a7, then ctx_68d583bd727e, ctx_a1900f45b0ea, ctx_8c27e905d167.

## Candidate lessons

- Orca codex CODE reviewers stopped twice on truncated combined reads even with ≤6-file slices; the cli row with a one-file-per-command rule read every file. Confirms L343; no new lesson.
