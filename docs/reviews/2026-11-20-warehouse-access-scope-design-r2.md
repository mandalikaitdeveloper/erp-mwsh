# DESIGN review r2 — warehouse access scope

- Reviewed commit: `39775aad8` (delta `37e565aca..39775aad8`)
- Reviewer: Codex CLI 0.170.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Author: Claude Code (`claude:fable`)

## Reply

Verdict: APPROVED  
Summary: Delta fixes accepted findings F1–F5. One low coverage gap remains; no high or medium findings.

Findings:
- id: F1
  severity: low
  rule: module-documentation §Rules 6
  path: docs/modules/warehouse/access-scope/README.md:171
  evidence: BR15 allows system positions to delegate scoped keys, but AC25 requires `warehouse:read` and does not specify a system position. AC26–AC27 cover other delegation cases.
  fix: Add AC for a system position without Warehouse read keys delegating a scoped key.

Coverage: Checked delta, r1 dispositions, dependency map lines 86–130, delegation helper lines 105–125, permission middleware, BSEC001 lines 70–100, and UI labels.  
Limitations: Did not run tests or runtime checks, per instruction. No whole-target reread.

## Dispositions (author)

- F1 (low): accepted. README AC28 added in the plan commit. A low finding starts no new DESIGN round;
  the PLAN review reads the module docs at its commit.

The DESIGN loop is closed: `APPROVED` at round 2.
