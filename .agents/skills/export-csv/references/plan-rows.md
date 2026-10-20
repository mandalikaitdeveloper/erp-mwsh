# Export CSV — Plan Task Rows

Copy into the `feature-plan` task table. Replace `<module>`, `<scope>`, and `<X>`. A
backend-only export (Standard) keeps T1–T3 and uses row T6b instead of T6 (no FE UIT document,
depends on T3 only). Full tier: every `fe` task depends on T1 (contract SHA).

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/<module>/<scope>/<scope>.schema.ts` (`<X>_REPORT_COLUMN_KEYS`, `Request<X>ReportSchema`, `Response<X>ReportSchema`), `<scope>.schema.test.ts`, `packages/shared/src/rbac/permissions.ts` (only for a new `*:export` key), `apps/api/prisma/seed-data/rbac.ts` | `export-csv`, `backend-module`, `backend-auth` | H01, D05, S18 | `cd packages/shared && bun test src/<module>/<scope>` (fails first); `bun run --cwd packages/shared gate` | – |
| T2 | be | endpoint | `<scope>.service.ts` (`reportRows`, `reportCsv`), `apps/api/src/test/<module>/<scope>/<scope>-report.service.test.ts` | `export-csv`, `backend-endpoint`, `backend-database`, `backend-testing` | S18, D04, D05, D09, C05, T01 | `NODE_ENV=test bun test --serial src/test/<module>/<scope>/<scope>-report.service.test.ts` (fails first) | T1 |
| T3 | be | route | `<scope>.{route,controller}.ts` (`/report/csv`, `/report/print`), `apps/api/src/test/<module>/<scope>/<scope>-report.routes.test.ts` | `export-csv`, `backend-endpoint`, `backend-auth`, `backend-testing` | S01, S02, S06, S15, H05, T02 | `NODE_ENV=test bun test --serial src/test/<module>/<scope>/<scope>-report.routes.test.ts` (401/403 fail first); `bun run --cwd apps/api gate`; `bunx turbo run typecheck --filter=@erp/web` | T2 |
| T4 | fe | api-client | `apps/web/src/features/<module>/<scope>/<scope>.service.ts`, `use.<scope>.ts` (`build<X>ReportRequest`, `useAction<X>Report`), `apps/web/src/test/<module>/<scope>/` | `export-csv`, `frontend-api-client`, `frontend-testing` | FA02, FT03, FT09, FD02, FD03, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/<module>/<scope>` (fails first) | T1 |
| T5 | fe | ui | `apps/web/src/features/<module>/<scope>/components/` (selection hook, `GenericReportActions`, `<Can>`) | `export-csv`, `frontend-ui`, `frontend-auth` | FU01, FU04, FU06, FS01 | `visual: /<module>/<scope>` (ALL, SELECTED, pending, error, no permission) | T4 |
| T6 | docs | docs | `docs/modules/table-reports.md` (dataset row), `docs/modules/<module>/api.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/testing/table-export-print-fe-uit.md` | `module-documentation` | – | links resolve; `bun run --cwd apps/api postman:validate` | T3, T5 |
| T6b | docs | docs | `docs/modules/table-reports.md` (dataset row), `docs/modules/<module>/api.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | links resolve; `bun run --cwd apps/api postman:validate` | T3 |

The contract lock registers no route (flow §6.2). T3 mounts the routes with real handlers,
`validate(...)`, and `requirePerm(...)`.

Notes the planner may add (no code):
- N1: permission choice (read key, or a dedicated `*:export` key for CSV).
- N2: columns that the actor may not read and how they are stripped.
- N3: rate limit for the new routes (S15), or the recorded gap.
- N4: round-trip escaping marker when the file re-imports text that may start with `=`, `+`, `-`, `@`.
