# Review PLAN r1 — item stock S7f

Reviewed SHA: `195e0dbcc` · Reviewer: codex:gpt-6-luna effort medium (Orca worker `ctx_e638dcfb76fd`, run `run_79e9bd95a49b`) · Author: claude:claude-opus-5-5

Verdict: REVISE (1 high, 1 medium)

## F1 (high) — T4 keeps NOT NULL, T6 changes it
fix proposed: make the Prisma fields nullable at the lock and keep the T4 SQL additive.
Disposition: **rejected**. Evidence: (1) a Prisma schema that says nullable while the database column is NOT NULL is drift: `prisma migrate diff` and the next `migrate dev` would generate the DROP NOT NULL again, and `migrate status` checks only applied files; (2) nullable Prisma fields at the lock change the generated types and break the API typecheck at the contract SHA, which L212 forbids (`docs/lessons/README.md` L212; `feature-plan` Task rules rule 2). T4 schema and T4 SQL agree (NOT NULL); T6 changes both together. The two phases are intended (plan N1).

## F2 (medium) — `test:ui <path>` invocation
Disposition: **rejected**. Evidence: `apps/web/package.json:15` defines `test:ui` as `vitest run --config vitest.ui.config.ts`; extra arguments are Vitest file filters. `vitest.ui.config.ts:7` includes `**/*.{test,spec}.?(c|m)[jt]sx`, and every listed T20–T22 path holds `.test.tsx` files. The S7e plan ran the same form (`docs/plans/2026-12-05-item-stock-s7e.md` T17–T21) with green results.
