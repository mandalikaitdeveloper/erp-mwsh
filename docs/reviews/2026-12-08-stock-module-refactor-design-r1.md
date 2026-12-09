# DESIGN review r1 — SOP architecture refactor (stock module and cross-module rules)

Stage: DESIGN · Round: 1 · Reviewed commit: `9d24f2daf`
Reviewer: codex:gpt-6-luna, effort high (user choice, start-feature step 4, 2026-12-08)
Author: claude:sonnet-5.5 (doc author); orchestrator claude:opus-5.5
Transport: `cli` row (`codex exec -s read-only`), spec `/tmp/sop-audit/specs/doc-r1-design.txt`

## Reviewer reply (verbatim)

Verdict: REVISE  
Summary: The design follows the recorded user decisions on paths, permissions, migrations, and scope. **[Certain]** Several acceptance claims conflict with the requirements or cannot be verified as written; the Ready coverage also misses requirements.

Findings:
- id: D1-F1
  severity: medium
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:36
  evidence: The non-goals prohibit status-code changes, while BR19 and AC3 require the old item-stock API path to return 404. AC5 also assigns the legacy `/:slug/stock` path to the item-stock tab, changing the response formerly served there.
  fix: Clarify that moved item-stock routes preserve their response contracts, while the explicitly removed paths return 404 and the repurposed tab path returns the item-stock response. Keep the user’s chosen path behavior.

- id: D1-F2
  severity: medium
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:192
  evidence: BR28 has no AC. BR38’s outside-client claim has no AC; AC26 covers only the Postman collection update. Yet C4 says every rule has an example, and Ready says every BR has an AC.
  fix: Add explicit acceptance coverage for BR28 and the confirmed Q4 client premise, then correct C4 and the Ready coverage statement.

- id: D1-F3
  severity: medium
  rule: T09
  path: docs/plans/2026-12-08-stock-module-refactor.md:253
  evidence: AC44 and tasks T19–T20 call for query-counter tests. T09 says the repository has no statement-count helper or exposed query events and requires hand review until one exists; the tasks do not specify adding instrumentation.
  fix: Either add a concrete test-instrumentation task and verification method, or align AC44 and the tasks with T09’s hand-review procedure and record the gap.

- id: D1-F4
  severity: medium
  rule: A02, A08
  path: .agents/skills/backend-dev-flow/references/rules/architecture.md:32
  evidence: The detailed architecture reference still says shared code belongs in business-agnostic `src/lib/` and that a service must never import another top-level feature. ADR 0029 permits domain code in `src/lib/` and declared provider edges. Plan task T6 updates `references/rules.md` but omits this detailed reference.
  fix: Include the detailed architecture reference in the rule-text update, so A02/A08 guidance agrees with ADR 0029 and the allow-list design.

- id: D1-F5
  severity: low
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:221
  evidence: AC12 says `git status` shows `routeTree.gen.ts` “in the same commit.” `git status` reports working-tree state; it does not establish which commit contains the file.
  fix: Verify generated route content separately, and use commit-level evidence for same-commit membership.

- id: D1-F6
  severity: low
  rule: -
  path: docs/plans/2026-12-08-stock-module-refactor.md:297
  evidence: C13 cites AC1–AC46 although the discovery defines AC1–AC52 and the QA scope includes all 52.
  fix: Update C13 to cite AC1–AC52 and the applicable gates.

Coverage:
- Verified the `/item-stock` mount in `warehouse.route.ts:27-28`; verified the legacy backend route mount at `:9,49-50`.
- Confirmed the legacy frontend stock feature is referenced by its service and tests, with no production feature import found. The backend legacy module is mounted and its module references are limited to the mount, schema export, and tests.
- Matched current source import edges for E1–E5 and the listed A02 groups. Reviewed the closure script, but did not recompute its file and line totals.
- Reviewed BR/AC traceability, abuse cases, permission-key invariance, no-migration scope, route changes, `slices-todo.md` decisions, and the changed module-doc sections, including BR30 and AC23.
- Idempotency: found; BR12 and AB6 preserve queue, hash, and replay identifiers.
- Race conditions: found; AB3 and AB8 cover slug shadowing and sign-off lock behavior.
- N+1: found; D09 and AC44 cover batching, with the instrumentation gap reported above.
- A01 Access control / API1 / API5 / API7: found for route permissions and scope in AC19 and AB1–AB5; API7 is n/a because no user-supplied URL behavior is added.
- A02 Misconfiguration / API8: n/a; no security configuration changes are specified.
- A03 Supply chain: n/a; no dependency changes are specified.
- A04 Cryptography: n/a; no cryptographic behavior changes are specified.
- A05 Injection: found; D05 requires shared enum sort keys.
- A06 Insecure design / API6: found; AB1–AB11 cover the scoped abuse cases.
- A07 Authentication / API2: n/a; authentication behavior is unchanged.
- A08 Data integrity: found; activity logging and queue identifiers are specified as unchanged.
- A09 Logging and alerting: found; activity logging is specified as unchanged; alerting is outside the described scope.
- A10 Exceptional conditions: found; old-path 404s and preserved error behavior are specified, with a conflicting non-goal reported above.
- API3 Object properties: found; BR30 preserves wire bodies, subject to the repurposed-path clarification above.
- API4 Resource consumption: found; D09 addresses query amplification; no cap changes are specified.
- API9 Inventory: found; the Postman collection is updated and the integration API remains separate.
- API10 Third-party APIs: n/a; no third-party API consumption changes are specified.

Limitations: I did not run tests or Git commands, as requested. I could not independently recompute closure totals: the referenced scratch script is outside the repository and hard-codes a different absolute checkout path.

## Dispositions

All six findings accepted and fixed by the doc author in `8c1f9b28e`:
- D1-F1: non-goal clarified (moved routes keep their contracts; removed old paths 404 per Q1; `/warehouse/:slug/stock` serves the item-stock tab).
- D1-F2: AC53 (BR28) and AC54 (BR38) added; C4 and the Ready coverage sentence corrected.
- D1-F3: AC44, T19, T20 name the proxy-client query count where a client is injected, else the A05 client argument or the T09 hand review.
- D1-F4: the rule-text task also updates `rules/architecture.md` and `cross-module.md`.
- D1-F5: AC12 checks the generated route tree content and `git show --stat` for commit membership.
- D1-F6: C13 cites AC1–AC54.

After r1 the branch merged `origin/staging` (`dd47141ab`, S8 #840): the ADR became 0030 and the lesson L520; `c5c9a41c7` aligned the plan with S8.

Candidate lessons: none new (staging L513 on chunked review diffs applies to the next rounds).
