# L372 — Check the runner memory before routing CI jobs to it

Date: 2026-12-01 · Area: tooling · Source: incident · Status: active
Keywords: self-hosted runner, CI, memory, OOM, turbo, concurrency, heap, swap, MemoryMax, VPS

## Symptom

The CI jobs moved to a self-hosted runner on a VPS with 2 vCPU and 7.4 GB RAM. During the sop-gate job the VPS stopped answering SSH, with RAM and swap full and a load average of 58. The kernel log of that boot shows "Out of memory: Killed process … (bun) … anon-rss:3532384kB" for the runner user. The VPS needed a restart.

## Cause

`turbo run gate` ran three typechecks in parallel, each with a 4 GB heap. The GitHub-hosted runner had enough RAM for that; the VPS did not. The move checked the installed tools, not the memory that the jobs need.

## Rule

Before routing CI jobs to a runner, compare their peak memory with its RAM; cap the runner memory.

## Guard

The runner service has `MemoryHigh=5G`, `MemoryMax=5500M`, `MemorySwapMax=2G` (systemd drop-in on the VPS), so the kernel kills the job, not the VM; ssh has `OOMScoreAdjust=-900`; swap is 8 GB. The sop-gate job runs `turbo run gate --concurrency=1` (commit e319b8368). A candidate owner line is the self-hosted runner section of `docs/testing/ci.md`.

## Evidence

Plan mini `docs/plans/2026-12-01-ci-drift-repair.md` task T5; PR #625.
