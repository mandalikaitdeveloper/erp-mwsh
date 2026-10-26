# PLAN review r1 — stock summary period (branch bugfix/stock-summary-period)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-fable-5-1). Reviewed commit: `4836df33`.

Verdict: REVISE
Summary: [Certain] Four plan gaps: import test coverage, month order in the UI fixture, security review gates, mandatory docs.

Findings:
- id: F1
  severity: medium
  rule: T03
  path: docs/plans/2026-10-26-stock-summary-period.md:79
  evidence: Issue #140 says the import uses the UTC month. The findings list the RM and FG import callers, and N5 says both call `assertWithinCorrectionWindow`. T3 covers four service test files but no import test.
  fix: Add RM and FG import tests that prove the correction limit follows the Jakarta month at a month change.
- id: F2
  severity: low
  rule: T03
  path: docs/plans/2026-10-26-stock-summary-period.md:83
  evidence: The design and T1 set `months[]` ascending. The T7 fixture uses `2026-07`, then `2026-06`, and expects headers in that order. The fixture does not match the planned backend response.
  fix: Change the fixture to `2026-06`, then `2026-07`; expect ascending headers.
- id: F3
  severity: medium
  rule: -
  path: docs/plans/2026-10-26-stock-summary-period.md:84
  evidence: The Full flow requires a backend and a frontend security review. T8 lists only `check:security` and the evidence file; neither names the skill, owner, or verification of the two reviews.
  fix: Add the backend and frontend security review gates with skill, evidence, and order before the code review.
- id: F4
  severity: low
  rule: -
  path: docs/plans/2026-10-26-stock-summary-period.md:84
  evidence: The given SOP asks for TODO and CHANGELOG updates. T8 lists only API docs, the Postman collection, the security evidence, and the ledger.
  fix: Add TODO and CHANGELOG updates to the docs task, or record the exception per the repo rules.

Coverage: plan, AGENTS.md, CLAUDE.md, docs/product-context.md, both rule catalogs, testing policy read in full. RM/FG/outlet schemas, FE RM/FG services, summary columns, month options, view-state, integration service read in full. Backend RM/FG services, receipt, RM hook, FE reject, RM/FG import callers read in the relevant ranges. Issue #140 read.
Limitations: No tests or gates run.

## Dispositions

- F1: accepted. T3 adds `apps/api/src/test/inventory/{rm,fg}/stock/import/service.test.ts`: with a frozen clock at the month change, `execute` with `<Jakarta month> - 6` passes the window and `- 7` throws 400.
- F2: accepted. T7 fixture is `2026-06`, `2026-07`; headers `Jun 2026`, `Jul 2026`.
- F3: rejected. `feature-plan` → Task rules 6: "Gates are not tasks." The security gate runs per track after its last task and the code review gate per track on Full (flow §7); the plan's Execution Context names the reviewer. The change brief now states the gate order in one line so the reader does not need the skill text.
- F4: rejected. `AGENTS.md` → Communication rules → Precedence: the repo rules override the personal SOP, and "the root `CHANGELOG.md`, `RECAP.md`, and `SISA-PEKERJAAN.md` are history; module docs and plans replace them for new work."
