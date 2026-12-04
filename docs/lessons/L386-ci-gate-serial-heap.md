# L386 — Run the CI gate one task at a time

Date: 2026-12-04 · Area: tooling · Source: verify · Status: active
Keywords: sop-gate, turbo, concurrency, heap, OOM, 137, NODE_OPTIONS, max-old-space-size

## Symptom

CI `sop-gate` failed on PR #719 (run 47290958530) and on `main` (run 47273259422): "JavaScript heap out of memory" in `@erp/api#gate`, exit 137, after about 10 minutes. `ci-ok` stayed red for every PR.

## Cause

`bunx turbo run gate` ran the API, web, and shared gates in parallel on the hosted `ubuntu-24.04` runner with `--max-old-space-size=4096`. The API typecheck alone needs more than 4 GB (L067), and three parallel `tsc` runs exceed the runner memory.

## Rule

Run turbo gate with --concurrency=1 and a 6 GB heap on the hosted CI runner.

## Guard

`.github/workflows/sop-gate.yml` runs `turbo run gate --concurrency=1` with `NODE_OPTIONS=--max-old-space-size=6144` and `timeout-minutes: 30`, with a comment that cites this lesson. Local proof: the serial gate passed in 2 min 17 s with a maximum RSS of 6.5 GB.

## Evidence

PR #719 CI runs 47290958530 (red) and the run after this fix; `docs/reviews/2026-12-04-datatable-page-size-cap-ci-r1.md`.
