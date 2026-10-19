# Frontend check-conventions (semantic linter)

> Design-time counterpart: the rule catalog in `.agents/skills/frontend-dev-flow/references/rules.md` (checker codes map to rule IDs there).

ts-morph linter for FE SOP rules that inspect function bodies. Run:

    cd apps/web && bun scripts/check-conventions.ts
    cd apps/web && bun scripts/check-conventions.ts --rule F001

Exit code 1 if any `error`-severity violation; `warn` never fails.

| ID | Severity | Rule |
|----|----------|------|
| F001 | error | No explicit `any` in `src/features/`, `src/components/`, `src/lib/`, `src/hooks/` — also bans `as any`, `Record<string, any>`, bare `Function` |
| F002 | error | Hooks calling `useMutation` must be named `useForm*`/`useAction*` |
| F003 | warn | Component files ≤ 400 lines |
| F004 | error | `useMutation` call has explicit type generic |
| F005 | warn | No local schema mirror (import from `@erp/shared`) — tracks SP4 migration |
| F006 | warn  | Exported function return type uses `unknown` — use specific DTO/interface instead |
| FS1 | error | No cross-feature `.service.ts` import (`.queries.ts`/hooks/types are fine) |

## Exceptions

None yet — add here (mirroring `apps/api`'s `R002_EXEMPT` pattern) if a rule needs a documented, reasoned exemption. Each entry must carry a one-line reason in the code, same as the backend convention.

## Auto-gates (wired)

Same mechanism as backend — `apps/web`'s `check`/`gate` scripts are picked up automatically by `lefthook.yml`'s `turbo run check`/`turbo run gate` and `.github/workflows/sop-gate.yml`'s `bunx turbo run gate`. No separate FE-specific hook/CI step exists or is needed (see sub-project 1, `docs/superpowers/specs/2026-07-16-ci-gate-monorepo-parity-design.md`).

Run the same gate locally in one shot:
```bash
cd apps/web && bun run gate   # check:conventions && check:arch && typecheck && vitest run
```
