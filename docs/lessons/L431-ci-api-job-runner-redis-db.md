# L431 — Set REDIS_DB in the API integration job

Date: 2026-12-04 · Area: tooling · Source: verify · Status: active
Keywords: backend-integration, REDIS_DB, runner, self-hosted, erp-ci, hosted, CI, main, timeout

## Symptom

`backend-integration` on `main` failed the same 9 tests on #719 and #722: Redis isolation (`REDIS_DB` NaN), benchmark `collectEnvironment`, S3 mocks, member caps (statement timeout after 102 s), and the RM CSV round-trip.

## Cause

`main` ran the job on the GitHub-hosted `ubuntu-24.04` runner with a 20-minute limit and no `REDIS_DB`. `staging` runs it on the self-hosted `erp-ci` runner with `REDIS_DB: "1"` and 45 minutes. The S3 and RM test code is identical on both branches.

## Rule

Set REDIS_DB in the backend-integration job env; the destructive test guard refuses a run without it.

## Guard

The backend-integration job sets `REDIS_DB: "1"` and 45 minutes on both branches. The runner differs by user decision (2026-12-04). `main` uses the hosted runner: a review found that a persistent self-hosted runner runs PR code. `staging` keeps the self-hosted `erp-ci` runner; that risk is a separate follow-up.

## Evidence

CI runs 47293150968 (#719) and 47312416933 (#722); hotfix `hotfix/forecast-group-page-size`.
