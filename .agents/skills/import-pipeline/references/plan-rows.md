# Import Pipeline — Plan Task Rows

Copy into the `feature-plan` task table. Replace `<module>`, `<scope>`, and `<X>`. Drop T1 when
the import writes only existing tables; then T2 has no dependency (`–`). Full tier: every `fe` task depends on T2 (contract SHA).

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | migration | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_<name>/` | `backend-database` | D01, D13 | `cd apps/api && bunx prisma migrate dev && bunx prisma migrate status` | – |
| T2 | contract | ARC | shared contract | `packages/shared/src/<module>/<scope>/import/import.schema.ts`, `import.schema.test.ts`, `packages/shared/src/rbac/permissions.ts`, `apps/api/prisma/seed-data/rbac.ts` | `import-pipeline`, `backend-module`, `backend-auth` | H01, H02, G12, S01 | `cd packages/shared && bun test src/<module>/<scope>/import` (fails first); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (L247) | T1 |
| T3 | be | BE | endpoint | `apps/api/src/modules/application/<module>/<scope>/import/import.{schema,service}.ts` (preview, getPreview), `apps/api/src/test/<module>/<scope>/import/import.preview.test.ts` | `import-pipeline`, `backend-endpoint`, `backend-testing` | S05, S06, S19, D09, E01 | `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/<module>/<scope>/import/import.preview.test.ts` (fails first) | T2 |
| T4 | be | BE | jobs | `.../import/import.service.ts` (execute, getStatus), `queue/<x>-import.{queue,worker}.ts`, `bulk/bulk.upsert.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/worker.ts`, tests `import.{lifecycle,worker,bulk,routes}.test.ts` | `import-pipeline`, `backend-jobs`, `backend-database`, `backend-testing` | J01, J03, J04, J05, J06, J07, D03, D04, S02, T07 | `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/<module>/<scope>/import/` (fails first); worker run against local Redis | T3 |
| T5 | be | BE | route | `.../import/import.{route,controller}.ts`, mount in `<scope>.route.ts`, `import.routes.test.ts` | `import-pipeline`, `backend-endpoint`, `backend-auth` | A01, S01, H05 | `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/<module>/<scope>/import/import.routes.test.ts` (401/403 fail first); `bun run --cwd apps/api gate`; `bunx turbo run typecheck --filter=@erp/web` | T4 |
| T6 | fe | FE | api-client | `apps/web/src/features/<module>/<scope>/import/{import.service,import.queries}.ts`, `use.import.ts`, `apps/web/src/test/<module>/<scope>/import/` | `import-pipeline`, `frontend-api-client`, `frontend-testing` | FA02, FT02, FT03, FT09, FD05, FD10, FS08, FQ01, FQ07 | `bun run --cwd apps/web test:logic src/test/<module>/<scope>/import` (fails first) | T2 |
| T7 | fe | FE | route | `apps/web/src/app/(application)/<module>/<scope>/import/index.tsx`, list-page entry button, `apps/web/src/routeTree.gen.ts` | `frontend-route`, `frontend-auth` | FS01, FQ04 | `bun run --cwd apps/web gate` | T6 |
| T8 | fe | FE | ui | `apps/web/src/features/<module>/<scope>/import/components/` | `import-pipeline`, `frontend-ui` | FU01, FU03, FU04, FU05, FU08, FA08 | `visual: /<module>/<scope>/import` (upload, preview, executing, done, error) | T7 |
| T9 | docs | ARC | docs | `docs/modules/<module>/api.md`, `docs/modules/<module>/ui.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | links resolve; status `implemented`; `bun run --cwd apps/api postman:validate` | T5, T8 |
| T10 | qa | QA | qa | `docs/qa/<YYYY-MM-DD>-<topic>.md` → Black box, White box | `frontend-testing`, `backend-testing`, `backend-security-review`, `frontend-security-review` | – | Per `docs/qa/README.md`: BB cases: no permission, foreign id, expired preview, both modes, failed job; WB row per BR; every row PASS | T9 |

Add the `self-review` and `hand-off` rows of each position group from the `feature-plan`
template (`.agents/skills/feature-plan/templates/plan.md`). The `qa` row exists only when `docs/qa/README.md` requires a
QA report; otherwise the plan records `QA report: n/a — <reason>`.

The contract lock registers no route (flow §6.2). T5 mounts the routes with real handlers,
`validate(...)`, and `requirePerm(...)`. Until the `be` track merges, `check:parity --strict`
fails in the `fe` worktree (exit 1); run `bun run check:parity` there, and the strict check after
the merge.

Notes the planner may add (no code):
- N1: lock form (token-fenced 60 s + request marker, or simple 1800 s) and the reason.
- N2: result retention (Redis 1 hour, or a Postgres result table for J10).
- N3: permission key (dedicated `:import`, or the module `write` key).

Ownership: `contract` owns `packages/shared/src/<module>/`, `permissions.ts`, and the seed until the
contract SHA. `be` owns the route mount. `be` owns `apps/api/src/config/queue.ts` and
`apps/api/src/worker.ts` in this plan (flow §6.3 single-writer files).
