# Plan review workflow r1 — wo-signature

- Reviewed SHA: f8b6f2d2f2841f779f8966af6eaa1e80ce729ba0
- Reviewer: codex:gpt-6-luna, effort high, read-only (first launch interrupted by a session restart; rerun on the same SHA)
- Date: 2026-11-24

## Reply

Verdict: REVISE
Summary: [Certain] T28–T41 cover most workflow rules, acceptance criteria, and race cases. Medium gaps remain in AB7 and BR30 verification, track ownership, executable verification commands, and the updated plan’s ownership record.

Findings:
- id: F1
  severity: medium
  rule: L007
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:164-169
  evidence: AB8–AB11 are named in task Verification, but AB7 is not. T31 checks AC39 and AC47 at the service layer; T32 checks AC46. No Verification requires direct API tests for all three AB7 bypasses—approve, correct, and add to PO—with no state change. BR30 is only partly covered: T31 names legacy approval, T32 names legacy allocation, and T34 names legacy visibility, but no task verifies that changing a legacy WO’s quantity removes legacy status or that unsigned legacy units retain the old box text. Those outcomes are in README.md:144.
  fix: Name AB7 and its approve, correction, and allocation API cases in Verification. Add checks for legacy quantity change and the old box text under BR30.
- id: F2
  severity: medium
  rule: L115; Ownership rules
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:119-125,163,178
  evidence: T28 assigns web enum narrowings to the contract task, while the ownership table forbids that track from writing `apps/web/` and assigns broad web feature and test paths to FE. T28 names grep terms, not the exact caller files or type errors required by feature-plan/SKILL.md:212. The addendum ownership note does not resolve the overlapping paths.
  fix: Name each narrowing file and its type error. Reconcile the contract exception with FE ownership by narrowing the FE paths or explicitly excluding those files from FE ownership.
- id: F3
  severity: medium
  rule: feature-plan Task rules; L120
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:163,170,174-175
  evidence: `bun run test:migration` has no root script; the script exists in `apps/api/package.json`. T35’s `api gate`, T39’s `web gate` and `verify-greps`, and T40’s `postman:validate` and `check-parity --strict` are not executable commands as written. The actual package scripts are `gate` and `postman:validate`; the root parity script is `check:parity`.
  fix: Write the runnable commands with package context, such as `bun run --cwd apps/api test:migration` and `bun run --cwd apps/api postman:validate`. Give the parity and security checks their actual command forms.
- id: F4
  severity: medium
  rule: L148
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:163
  evidence: T28 adds a named constraint for `REPLACED_STALE` roles, but does not list the existing exact-name assertion file. `apps/api/src/test/migration/recommendation-sign-off.migration.test.ts:85-98` asserts the full list of `recommendation_sign_offs_*` CHECK names, so the new constraint changes that assertion’s expected list. The prior note N2 only inventories assertions for `rm_work_orders`.
  fix: Add the existing migration test to T28’s files and update its expected constraint list, or narrow its assertion scope.
- id: F5
  severity: medium
  rule: feature-plan Checklist
  path: docs/plans/2026-11-23-wo-recommendation-signature.md:26-37,157-180
  evidence: The new tasks T28–T41 are absent from `## Per position`, which still lists only T1–T27. The new task groups also have no explicit hand-off rows. The checklist requires the position table to list every task and each group to end with self-review and hand-off rows (`.agents/skills/feature-plan/SKILL.md:221-224`).
  fix: Update `## Per position` with T28–T41 and add the required self-review and hand-off rows for the new groups.

Coverage: Checked the reviewed commit and full plan; feature-plan rules and checklist; flow §6.2–§6.4; requested module README, data, API, flow, and UI sections; DESIGN review r4; relevant API service files, migration test, package scripts, and Vitest configs. Checked the requested lessons, including L014, L085, L137, L148, L167, L247, and L272. Confirmed T29 names AB9 and T32 names AB11, and traced the listed WO writers, approval paths, PO allocation helper callers, and candidates reads to existing files. Did not run tests.
Limitations: Did not execute migrations, tests, type checks, or security gates, as requested.

## Dispositions

- F1: accepted. T31 and T32 name the AB7 route cases (approve, correction, add-to-PO with no state change) and the BR30 legacy quantity change; T37 the old box texts.
- F2: accepted. Grep shows no production web narrowing of the bulk code enum (the UI shows the server message); the only web file is the test fixture, owned by T28 and excluded from fe.
- F3: accepted. Every command now has its package context (`bun run --cwd apps/api test:migration`, `postman:validate`, gates, `bun run check:parity`, `check-parity --strict`, `check:security`).
- F4: accepted. T28 lists `recommendation-sign-off.migration.test.ts:85-98` (exact CHECK name list, L148).
- F5: accepted. Per position row for the workflow change; hand-off rows T42-T46.
