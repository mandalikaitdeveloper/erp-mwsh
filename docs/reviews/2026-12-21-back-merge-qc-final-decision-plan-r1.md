# PLAN review r1 — back-merge QC final decision (#995) into staging

Reviewed SHA: 4f6a3c19e · Reviewer: codex:gpt-6-luna, effort medium (Orca worker) · Date: 2026-12-21

## Reply

Verdict: REVISE
Summary: Plan covers BR1–BR14 and AC1–AC12 broadly, with migration, idempotency, stock-ledger conversion, and race work called out. Revise ownership, contract-lock evidence, task sizing, and acceptance coverage before approval.

Findings:
- id: P1
  severity: high
  rule: docs/team.md Path ownership; flow §6.3
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:289,321
  evidence: T1 assigns all 135 merge-conflict paths to ARC as a contract task; those include apps/api/src/** owned by BE and apps/web/** owned by FE. Ownership row says ARC may write everything in T1, which conflicts with team path ownership and flow §6.3 single writers.
  fix: Move conflict resolution and merge orchestration outside ARC worker task under permitted orchestrator flow; assign each changed path to its team position and keep contract-lock commit limited to schema, migrations, shared contract, and permission paths.
- id: P2
  severity: high
  rule: feature-plan Task rules 2; flow §6.2 step 4
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:289-290,313
  evidence: N1 explicitly accepts a red merge; T1 expects typecheck red until T2–T10. §6.2 permits errors only in named caller files, but no draft-lock typecheck has produced the caller list; T2 says list will be made later. Contract task also includes removing shared QC schemas consumed by both tracks before BE and FE finish, contrary to Task rules 2 and  ownership rule to remove shared schema only after both tracks merge.
  fix: Keep pre-lock merge type-safe with transitional compatibility or isolate intentional caller breakage in a listed, evidence-backed handoff. Defer shared-schema removals to ARC task after BE and FE merge; update dependency graph and lock verification accordingly.
- id: P3
  severity: high
  rule: L215; feature-plan Task rules 1
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:295
  evidence: T7 bundles goods issue, handover, issue, penyerahan, attachment, route wiring, removals, and their test trees into one task. This spans multiple services and feature surfaces, far beyond one large backend task per worker launch (L215), and cannot reasonably form one layer-sized commit.
  fix: Split T7 into commit-sized tasks by service/layer and preserve explicit dependency/test coverage.
- id: P4
  severity: medium
  rule: feature-plan Task rules 1; Checklist
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:290-292
  evidence: T2 depends on T3, but T3 has no dependency and is a contract-track self-review. It can run before the contract change exists; T4 only depends on T2. The flow also requires an approval commit task with files, but no task records the plan approval commit.
  fix: Put ARC self-review after T2, make T4 depend on T3, and add approval commit row with plan file and verification.
- id: P5
  severity: medium
  rule: feature-plan Checklist AC mapping; testing-policy
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:301-302
  evidence: T15 includes qc screens, route tree, sidebar, and permission scopes, but Verification only names logic/UI test globs without a screen-by-screen rendered-value mapping; T16 says visual evidence but does not name before/after or state/viewport evidence. UI scope requires black-box cases in QA and rendered UI verification per each screen AC.
  fix: Name exact list/detail/receive-dialog UI cases and screenshots with matching state and viewport. Map every screen-visible requirement to a UI assertion or QA visual case.
- id: P6
  severity: medium
  rule: feature-plan Task rules 10–11
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:294,296-298
  evidence: T6, T8, T9, and T10 run tests but do not consistently name held-lock/race tests for every write-path mode gate or idempotency key lock. T7 names only receive race. Design explicitly states adapter forwards caller idempotency, and BR14 script uses lot lock and idempotency key.
  fix: Name a concrete held-lock test for each post-lock check and idempotency-key lock, including backfill retry/replay and item-ledger caller paths.
- id: P7
  severity: low
  rule: feature-plan Task rules 7; plan-checks.md Ownership and callers
  path: docs/plans/2026-12-21-back-merge-qc-final-decision.md:240,296
  evidence: T8 scopes outside-module readers to wildcard directories and “only where they read qc_penyerahan”; no enumerated owner list or grep output proves every caller/test hit has a task. plan-checks.md requires every hit to have an owner row.
  fix: List each discovered reader, test, and screen path in T8 or another owner task after the required caller grep.

Coverage: Read required AGENTS.md, flow §5/§6.2/§6.3/§7, feature-plan skill and plan-checks, team ownership/boundary rules, full target plan, and API/web package scripts. Checked BR1–BR14, AC1–AC12 mapping, migration ordering, idempotency S11, races D12–D14, N+1/performance treatment, T7 size, merge strategy, and named test/script commands; `test:migration`, `postman:validate`, `test:logic`, and `test:ui` exist.
Limitations: Read-only review; no tests or commands that modify repository. Could not inspect private `/tmp/qc-back/` conflict contents or run draft-lock typecheck, so completeness of path inventory and actual caller errors remain unverified.

## Dispositions

- P1 accepted in part. One holder holds every position (`docs/team.md` Positions), and the CI ownership check counts a merge commit only where it differs from the automatic merge (`docs/team.md:317`). T1 runs before fan-out, so no second writer exists. Accepted part: T1 is now mechanical only (side picks, keep or delete, moves); every hand edit in `apps/api/src` or `apps/web` is a BE or FE task (N4).
- P2 accepted in part. A green merge commit is not possible: #995 QC code imports the deleted `lib/stock-ledger.ts` (Design → Caller matrix), and a transitional shim of the old ledger would be a second ledger (BR2). The caller list comes from the T2 draft-lock typecheck (L566), recorded in the ledger with an owner task per file; it cannot exist before the plan approval (Plan gate). Accepted part: the S4-2c shared schema removal moves to T22 after both tracks merge (L246).
- P3 accepted. T7 split into T7 (issue) and T7b (handover, Penyerahan, route, attachment).
- P4 accepted. T0 approval row added; T3 has no dependency (it runs before the start bundle, as the template says) and T2 no longer depends on it.
- P5 accepted. N6 names the UI cases; T16 names the browser check. Before/after screenshots apply only to a redesign track (AGENTS.md Testing policy), which this is not.
- P6 accepted. Held-lock tests named in T5, T6, T7, T7b, T10.
- P7 accepted. T8 lists every reader from the 2026-12-21 grep (N5).
