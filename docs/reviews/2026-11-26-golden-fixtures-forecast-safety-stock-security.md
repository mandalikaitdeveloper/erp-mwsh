# Security review: golden fixtures for the MODEL safety stock (track be)

Task: T13 · Branch: `feature/golden-fixtures-forecast-safety-stock` · Base: `origin/main` (`a3e15cb8f`)
Reviewed: `git diff a3e15cb8f..95dd5fe7f -- apps packages scripts .github package.json` (T6 `906b8c9bd`, T7 `536644424`, T8 `4e7f003e6` + fix `4cc9808d2`, T9 `4a36d6860`, T10 `02c57a2c8`, T11 `4fc10cc29`, T12 `95dd5fe7f`)
Plan: [2026-11-26-golden-fixtures-forecast-safety-stock](../plans/2026-11-26-golden-fixtures-forecast-safety-stock.md), tasks T6–T12
Reviewer: this session (claude:opus-5.5), the BE holder in solo mode
Rules: S01, S04, S08, S12, S22, D04, D07, D09, A08, A09, T05, T13

Scope: apps/api (`src/lib/planning/forecast.formula.utils.ts`, `src/modules/application/forecast/internal/forecast.run.shared.ts`, and the tests under `src/test/golden/`, `src/test/arch/`, `src/test/forecast/`, `src/test/prodev/forecast/`), plus `scripts/check-golden-fixtures.ts`, `package.json`, and `.github/workflows/sop-gate.yml`. 12 files, 1,948 insertions, 22 deletions.
Skill: backend-security-review
Findings: none high or medium. L1 (low): `approved_by` and the label record intent, not consent; in solo mode the PR author can set both (abuse case AB3, ADR 0019 Consequences). L2 (low): the CI step parses JSON from the PR head on the runner; a very large fixture file costs runner memory only (the job has `timeout-minutes: 5`, read-only token).
Remediation: L1 needs none; it is a documented limit, and the user's answer in the plan stays the proof of approval. L2 fixed after CODE review r1 (F4): a golden set above 1,000,000 bytes fails before parsing. CODE review r1 F1 (label for any changed path under the folder) fixed in the same commit; both have script tests.
Re-review: forecast tests 1755 pass 0 fail (T7); golden runner 20 pass and storage test 6 pass (T8); arch 74 pass (T9); script tests 258 pass, `typecheck:scripts` 0 (T10, T11); prodev forecast 14 pass (T12); API `tsc` 0 errors; `check:conventions` 0 error; `check:security` PASS (21 changed files, 1 security scope) on `785f6d344`.
Status: PASS

## Routes reviewed

No route changed. `git diff --name-only a3e15cb8f..95dd5fe7f` lists no `*.route.ts` and no controller file. The forecast run keeps its callers, its permission keys, and its request schema. T7 only moves the safety stock composition into a pure helper (`forecast.run.shared.ts:176-196`, `:447`).

## Business rule coverage

| Rule | Evidence |
|---|---|
| BR1–BR7, BR9, BR10 | `src/test/golden/model-safety-stock.golden.test.ts` (20 cases, AC1–AC13); mutation check AC19 failed 4 cases and was reverted (ledger) |
| BR8 | `src/test/forecast/forecast.run.golden-storage.test.ts` (5 stored cases through `processRunChunk`) |
| BR11, BR12, BR14, BR16 | `src/test/arch/golden-fixtures.arch.test.ts` (12 tests, planted sets under `/tmp`) |
| BR13, BR15, BR15a, BR15b | `scripts/__tests__/check-golden-fixtures.test.ts` (17 tests, hostile label included) |
| BR17 | `inventory` of `model-safety-stock.json` names the existing literal tests |
| BR19 | `forecast.formula.utils.test.ts` (defaults, lead time 0, rounding); the forecast suite passes with no changed expectation |
| BR20 | `prodev/forecast/forecast.service.test.ts`; `rg -e resolveMae -e leadTimeFactor -e safetyStockQty` finds nothing |
| BR18 | Records task T15 (rule docs) |

## Checklist walk

- Authorization (S01, S05): no route, controller, or permission change. n/a.
- SQL (D04, D05, D09): no new query in production code. The storage test calls `processRunChunk`, which keeps its tagged templates. No loop query added.
- Input (H02, H03): no request schema change.
- Data exposure (H04, E04, S03): no response change. Error texts unchanged.
- Configuration (S04, S07, S08): no new env variable, secret, or dependency. The CI step adds env values from the event payload only.
- Jobs (J04, J06): the forecast run worker path calls the same code; no payload change.
- Organization scope (S09): no boundary added.
- Fraud and integrity (S10–S19): no stock or money write path changed. The safety stock values keep their formula; the storage test proves the 2-decimal rows (S12, D07: float rounding of a ratio is allowed by ADR 0016).
- Identity, outbound calls, cost (S20–S26): no outbound call. The CI step reads labels, SHAs, and refs only through `env:`; no `${{ }}` inside `run:` (GitHub, "Security hardening for GitHub Actions", script injection). The script runs `git` through `Bun.spawnSync` with an argument array, never a shell.

## Abuse-case walk

No mutating endpoint changed. The fixture abuse cases of the plan:

| Abuse case | Guard | Evidence |
|---|---|---|
| AB1 formula change plus a fixture edit in one PR | `check:golden` needs a new `change_reason` and `approved_on`; CI needs the label | script tests AC20, AC16 |
| AB2 an expected value computed by the implementation | JSON data cannot import code; folder allows only JSON and runners | arch test AC14 |
| AB3 the author sets the label alone | residual risk, L1 | ADR 0019 Consequences |
| AB4 a failing case deleted | removed case fails; retire instead | script test AC23 |
| CI label injection (review F1) | labels through `env:` and `--labels-env`, parsed as JSON | script test "a hostile label from the environment is data" |

### Coverage (owasp.md)
- Idempotency: n/a: no POST, PUT, PATCH, or DELETE handler changed.
- Race conditions: not found: checked T7; the run keeps its lock order in `processRunChunk` (`lockForecastMonthsShared`, `FOR UPDATE` on `finish_goods` and `forecasts`); no new write.
- N+1: not found: checked the helper (pure, no I/O, A09 arch test green) and the refactor (no new query).
- A01 Access control / API1 / API5 / API7: n/a: no route or permission change.
- A02 Misconfiguration / API8: not found: checked the workflow diff; token permissions unchanged (`contents: read`, `pull-requests: read`).
- A03 Supply chain: not found: no new dependency; the CI step runs the base copy of the checker, so a PR cannot change it.
- A04 Cryptography: n/a: no secret, token, or hash handling.
- A05 Injection: not found: checked the CI step (env only, no `${{ }}` in `run:`) and the script (argument arrays, JSON parsing); hostile label test passes.
- A06 Insecure design / API6: found L1 (low, documented limit).
- A07 Authentication / API2: n/a: no auth change.
- A08 Data integrity: not found: checked the refactor (same defaults with `??`, same rounding) and the storage test of the written rows.
- A09 Logging and alerting: n/a: no activity log or logger change.
- A10 Exceptional conditions: not found: checked the system ratio guard (same 400 and skip paths; existing tests pass).
- API3 Object properties: n/a: no response or request schema change.
- API4 Resource consumption: found L2 (low, CI runner only).
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a: no outbound call.

## Re-review

`bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` on `785f6d344`:
`security-quality: PASS (21 changed files, 1 security scope(s))`.

After CODE review r1 fixes (`b06f4a97c`): script tests 19 pass, `test:scripts` 260 pass, and
`check:security` on the ledger commit: `security-quality: PASS (30 changed files, 1 security scope(s))`.
The 21-file line above is superseded.
