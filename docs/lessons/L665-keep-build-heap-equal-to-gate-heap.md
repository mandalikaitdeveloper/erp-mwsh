# L665 — Keep the package build heap equal to the gate heap

Date: 2026-12-26 · Area: tooling · Source: verify · Status: active
Keywords: build, heap, node_options, tsc, sop-gate, oom

## Symptom

In PR #1108, job `sop-gate (@erp/web)` failed at step `@erp/api#build` (CI run 51888904972, job 160425566767). `tsc -p tsconfig.build.json` printed "Ineffective mark-compacts near heap limit" and aborted with SIGABRT. The build command and the CI step then exited 137.

## Cause

The `build` script in `apps/api/package.json` sets `NODE_OPTIONS=--max-old-space-size=4096` inline. An inline value overrides the workflow env of 6144 (`.github/workflows/sop-gate.yml`). This branch adds types. A local `--extendedDiagnostics` run reported "Memory used: 4236492K" (about 4.04 GiB, the TypeScript heap estimate) and 1,713,601 types. The CI GC log and the fatal message prove that the compiler hit the 4096 MiB heap limit.

## Rule

Keep the heap in a package build script equal to the gate step value; inline NODE_OPTIONS overrides the workflow env.

## Guard

The `build` script value in `apps/api/package.json` is now 6144, equal to the gate step. There is none yet as an automatic check.

## Evidence

Log `/tmp/recommendation-revision/sop-web.log` lines 255-305; PR #1108; CI run 51888904972; job 160425566767. The fix commit is `build(api): raise the API build heap to the gate value` on `feature/recommendation-approval-v3`.
