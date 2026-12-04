# L431 — Set REDIS_DB in the API integration job

Date: 2026-12-04 · Area: tooling · Source: verify · Status: active
Keywords: backend-integration, REDIS_DB, runner, self-hosted, erp-ci, hosted, CI, main, timeout

## Symptom

`backend-integration` on `main` failed the same 9 tests on #719 and #722: Redis isolation (`REDIS_DB` NaN), benchmark `collectEnvironment`, S3 mocks, member caps (statement timeout after 102 s), and the RM CSV round-trip.

## Cause

`main` ran the job on the GitHub-hosted `ubuntu-24.04` runner with a 20-minute limit and no `REDIS_DB`. `staging` runs it on the self-hosted `erp-ci` runner with `REDIS_DB: "1"` and 45 minutes. The S3 and RM test code is identical on both branches.

## Rule

Set REDIS_DB in the backend-integration job env; keep PR jobs on hosted runners.

## Guard

The `main` job sets `REDIS_DB: "1"` and 45 minutes and stays on the hosted runner (user, 2026-12-04, after a high review finding: a persistent self-hosted runner runs PR code). Two staging test fixes were cherry-picked (aa2f3d888, 4d43c7e7f). No lint compares the two branches' workflows.

## Evidence

CI runs 47293150968 (#719) and 47312416933 (#722); hotfix `hotfix/forecast-group-page-size`.
