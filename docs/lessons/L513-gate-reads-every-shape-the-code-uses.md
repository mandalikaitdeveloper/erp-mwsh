# L513 — A gate reads every shape the code uses, or reports the shape it cannot read

Date: 2026-12-08 · Area: tooling · Source: user · Status: active
Keywords: S1, R002, BSEC005, F002, archunit, check-conventions, relative import, factory handler, processor, gate gap, audit

## Symptom

The user saw SOP violations that every machine gate passed. An audit of staging `de30ccbe7` found 30 cross-feature imports (A02) and 22 wrapped mutation hooks (FD10) behind green gates.
The R002 checker skipped 36 factory handlers, and BSEC005 skipped the processor files.

## Cause

Each gate selected its input by one surface form. S1 matched the literal text `modules/application/` and only `*.service.ts`, so a relative `../../forecast/...` import passed.
R002 read only `Identifier` handlers, BSEC005 only `*.worker.ts`, and F002 only a direct `useMutation`. A shape outside the form was neither checked nor reported.

## Rule

Resolve relative imports and follow factory handlers through the type checker; report a shape the gate cannot resolve.

## Guard

Fixture tests per missed shape: `src/test/arch/cross-feature-imports.test.ts`, the factory cases in `src/test/conventions/r002.test.ts`, the processor cases in `scripts/__tests__/check-security-quality.test.ts`.
R002 reports a handler it cannot resolve. Known S1 hits sit in `s1-baseline.ts`, and a stale row fails.

## Evidence

Audit `/tmp/sop-audit/HANDOFF.md`; plan `docs/plans/2026-12-08-sop-gate-gaps.md` T1.
