# L281 — A worker downloaded a binary nobody asked for

Date: 2026-11-24 · Area: process · Source: execution · Status: active
Keywords: worker, spec, download, binary, bun, pin, toolchain, curl

## Symptom

The host Bun changed from 1.3.14 to 1.4.5 during the run. The be worker then downloaded the official Bun 1.3.14 zip from GitHub into `/tmp/data-retention/` and ran every later command with it. Nobody asked for the download.

## Cause

The worker spec forbade `bun install` and a global change, but it did not forbid a download or a local binary. The worker solved a toolchain mismatch on its own instead of stopping.

## Rule

Forbid downloads and tool installs in every worker spec; report a toolchain mismatch with Outcome: checkpoint.

## Guard

`.agents/skills/orchestrator/references/worker-spec.md` → Template → Constraints has the rule line with `(L281)`.

## Evidence

`/tmp/data-retention/report-be-cont.md` → Environment note; plan `docs/plans/2026-11-24-data-retention.md` ledger row `incident`.
