# CODE delta review r1 — data-retention T24–T26 (QA Q1–Q3 fixes)

Reviewed commit: b1dce0644 (git diff 7253c8c3e..b1dce0644, plan excluded) · Reviewer: Codex CLI, gpt-6-luna, effort high, read-only

## Reply

Verdict: APPROVED
Summary: T24’s proxy uses the locked Nitro version’s development-only `devProxy` API and routes `/api/**` to the backend without double proxying. T25’s `csv-parse` call sites and Bun overrides match the installed types and lockfile; T26 preserves the other footer classes, and no `sm:gap-0` remains on a `DialogFooter`.

Findings:
- id: F1
  severity: low
  rule: S08, G15
  path: docs/ai-development-flow.md:81
  evidence: The chore row still instructs `bun audit`; `docs/testing/ci.md:85` says to run it locally. Other dependency guidance also says to run `bun audit`, while the new documented command is `bun run check:audit`, which ignores the recorded GHSA.
  fix: Update direct audit instructions in the workflow, CI guide, and dependency rules to use `bun run check:audit`. Keep `bun audit` where it describes the wrapper’s underlying command.
- id: F2
  severity: low
  rule: -
  path: .agents/skills/backend-dev-flow/references/dependencies.md:8
  evidence: “Add a row only when no fixed version can be installed, the package is dev-only (`bun audit --production` passes), and the user accepts the risk” exceeds the 20-word procedural sentence limit.
  fix: Split the instruction into sentences of at most 20 words each.
- id: F3
  severity: low
  rule: -
  path: .agents/skills/backend-dev-flow/references/dependencies.md:14
  evidence: The row says the fix is “minimatch 11.” GitHub’s advisory lists `11.0.1` as the patched version, so earlier 11.x versions remain affected. [GitHub Advisory Database](https://github.com/advisories/GHSA-g3hv-75wg-m249)
  fix: State the fixed version as `11.0.1` or later.

Coverage: Read the delta and relevant workflow documentation. Checked Nitro 3.0.1 development proxy types and middleware, `csv-parse` 7.0.3 import paths, option types and return types, Bun override entries against `package.json` and `bun.lock`, advisory scope, and changed dialog footer classes.
Limitations: Did not run tests, gates, builds, or runtime proxy requests, as instructed.
## Dispositions

- F1 accepted: fixed in b13b738f1 (rules.md G15/S08, owasp.md, security.md, typescript-code.md, backend-security-review, frontend-security-review, frontend-verify table, flow §2.0 chore row, testing/ci.md). Descriptive mentions stay.
- F2 accepted: fixed in b13b738f1 (numbered list of three conditions).
- F3 accepted: fixed in b13b738f1 ("11.0.1 or later").
