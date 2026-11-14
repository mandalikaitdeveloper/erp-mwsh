---
name: module-documentation
description: 'Templates and rules for the permanent module docs in docs/modules/ — README (PRD-lite: purpose, actors, permissions, scope, business rules, abuse cases, acceptance), data.md (ERD, delete strategy), flow.md (flows, state transitions, jobs), api.md (endpoints and permissions), ui.md (screens, routes, forms) — plus the ERP records that go with them: the Postman collection, the frontend UIT document, and the global API docs. Covers backend and frontend in one place. Use when feature-design writes or changes a module design, when a change alters a module''s behavior, data, API, or screens, when the user says "dokumentasi modul", "bikin PRD", "ERD", "flow modul", "update docs modul", "postman", "UIT", or when module docs and code disagree.'
---

# Module Documentation

Each module has one folder: `docs/modules/<module>/`. The name matches
`apps/api/src/modules/application/<module>/`, `packages/shared/src/<module>/`, and
`apps/web/src/features/<module>/`. The folder describes the module as it is designed now, for
the backend and the frontend together. It is permanent: every change that alters the module
updates it. `feature-context-load` reads it before code.

This replaces a per-change spec. The per-change part (tasks, owners, order) lives in the plan
(`feature-plan`).

A module with several features (for example `qc` with `incoming`, `issue`, `handover`,
`attachment`) keeps one folder. Each file has one section per feature. When the README grows
over 200 lines, split it: `docs/modules/<module>/<feature>/` with the same file set.

## Files

Write only the files that the module needs. An empty template is noise.

| File | Required when | Template |
|---|---|---|
| `README.md` | Always. Include `Abuse cases` when the module touches money, stock, permissions, imports, exports, or scoped data (outlet, warehouse, integration client) | `templates/README.md` |
| `data.md` | The module owns Prisma models | `templates/data.md` |
| `flow.md` | A multi-step flow, a status lifecycle, a BullMQ job, or a cross-module call exists | `templates/flow.md` |
| `api.md` | The module has endpoints | `templates/api.md` |
| `ui.md` | The module has screens in `apps/web` | `templates/ui.md` |

`docs/modules/README.md` is the index: one line per module with its status. Add the line when you
create a module folder.

## Rules

1. **One fact, one place.** Do not repeat a fact in two files. Link to it: `see data.md#po`.
2. **The code wins after it exists.** After the contract lock, the source of the wire contract
   is `@erp/shared` (`packages/shared/src/<module>/`) and the route files. `api.md` names
   endpoints, permissions, and error cases. It never copies Zod fields. `schema.prisma` and
   `apps/api/prisma/migrations/` are the schema source. `data.md` shows the model and the
   decisions, not every column type.
3. **Mark the status of each item:** `implemented`, `planned (<plan path>)`, or `removed`. An
   agent must see what exists today. The `Status` column of `docs/modules/README.md` uses the
   product vocabulary of `docs/prd/README.md` (`idea` … `implemented`).
4. **Diagrams are Mermaid** (`erDiagram`, `stateDiagram-v2`, `sequenceDiagram`, `flowchart`). Never write a semicolon inside a Mermaid statement; use a comma, because Mermaid ends the statement there (L167).
   No images. `ui.md` may add one `wireframe` fenced block per screen
   (`design-board/references/wireframe.md`). `design-board` renders both.
5. **SOP decisions only.** `README.md` has a short `SOP decisions` table. List only the rules
   where the design makes a choice: delete strategy (D11), ownership scope (S05), queue job or
   direct call (J02), list pagination (D10, FD04), breaking contract (H06), and similar. The
   review gates check the other rules.
6. **Abuse cases.** A module that touches money, stock, permissions, imports, exports, or scoped
   data has an `Abuse cases` table in `README.md`. The AB4 cross-scope row is required for every
   model that belongs to a scope (S09, T10). One row per attack: case, attack, expected result,
   rule ID, and test. Each row becomes a test (T11).
7. **Product vocabulary** comes from `docs/product-context.md`. Do not invent domain terms. If a
   term is `PENDING` there, ask the user. ERP has no built-in tenant: do not describe Mandalika,
   Flamboyan, or Performance as a scope.
8. **Write in simplified English** (`docs/conventions/writing-standard.md`). UI text quoted from
   the screens stays in Indonesian.
9. **Keep it short.** A module README over 200 lines usually holds plan content. Move task
   detail to the plan.
10. **Never fabricate.** Read the source before you write a fact. An unknown value is
    `TBD <!-- verify -->`.
    Before you write a status code, read the route `validate(...)` status and the schema strictness (L106).
11. **Runbook steps pass the API.** A step that tells an operator to run an ERP action must pass
    that action's validators. Read them before you write the step (L046).

## Sources — read before writing

| Source | For |
|---|---|
| `packages/shared/src/<module>/**/*.schema.ts` | Schema and DTO names, enums → `api.md`, `ui.md` forms |
| `packages/shared/src/rbac/permissions.ts` | Permission keys → README, `api.md`, `ui.md` |
| `apps/api/src/modules/application/<module>/**/*.route.ts` | Endpoint list, `validate(...)`, `requirePerm(...)` → `api.md` |
| `*.controller.ts` | Status codes from `sendSuccess(c, data, <code>)`: 201 create, 202 enqueue, 200 read → `api.md` |
| `*.service.ts` | Business rules, thrown `AppError` subclasses, limits → README, `api.md` errors |
| `apps/api/prisma/schema.prisma` | Models, relations, indexes, enums, `deleted_at` → `data.md` |
| `apps/web/src/app/(application)/<module>/`, `apps/web/src/features/<module>/` | Routes, screens, forms → `ui.md` |

## ERP records

These records exist outside `docs/modules/` and stay current with every change:

| Record | Path | Rule |
|---|---|---|
| Postman collection | `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | One collection. Structure: root → module folder → feature folder → endpoint items. Variables `base_url`, `access_token`, `refresh_token`; header `Authorization: Bearer {{access_token}}`; no CSRF. Upsert by folder name; never rewrite the root `item` array. Template: `templates/postman-folder.json.tmpl`. Check: `bun run --cwd apps/api postman:validate`. A script that writes the file keeps its `\uXXXX` escape style; the diff only adds lines (L044) |
| Frontend UIT document | `docs/testing/<scope>-fe-uit.md` (kebab-case) | Required for a scope with a user-facing route, form, table, upload, permission gate, or visual state. Template: `templates/fe-uit.md`. A backend-only scope records `N/A — no user-facing UI` in the plan instead |
| Global API docs | `apps/api/docs/CONVENTIONS.md`, `ERROR_HANDLING.md`, `AUTH.md`, `DATABASE.md` | Written once for the project: boundary casing (`snake_case` responses), ISO 8601 UTC dates with `zDate`, pagination `page` and `take` (max 100), the error envelope, the PASETO and refresh-cookie flow, the ERD. Link to them; never copy them into a module folder |
| Legacy module docs | `apps/api/docs/application/<module>/<feature>/README.md`, `frontend-integration.md`, `docs/App/<module>/` | History. Read them as input when a module has no `docs/modules/` folder yet. Do not add new content there |

## Contract-ready gate

An endpoint is ready for the frontend when all of these are true:

1. The request and response schemas exist once in `@erp/shared`. The backend re-exports them;
   the frontend imports them. No mirror exists.
2. A backend test parses a real response with the `@erp/shared` response schema
   (`ResponseSchema.safeParse(...)`).
3. `api.md` lists the endpoint, its permission, its success code, and its error cases.
4. The Postman collection has the endpoint.
5. A scope with UI has its UIT document, or the plan records the N/A decision.

## When to update

| Change | Update |
|---|---|
| New module | Create the folder and the index line (`feature-design`) |
| New or changed business rule | `README.md` → Business rules, and `flow.md` if it changes a flow |
| New attack path found in review or production | `README.md` → Abuse cases, and a test (T11) |
| Prisma migration | `data.md` |
| Endpoint added, changed, or removed | `api.md`, the Postman collection |
| Screen, route, form, or list filter | `ui.md`, the UIT document |
| Plan finished | Change `planned (...)` to `implemented` in the same branch |

The last task of every plan that changes a module updates its docs. The code review gate checks
that docs and code agree.

## Checklist before commit

- [ ] Every file in the folder is required by the table above.
- [ ] Every item has a status.
- [ ] No Zod fields or column types are copied from code.
- [ ] Every permission key in `api.md` and `ui.md` exists in, or is planned for,
      `packages/shared/src/rbac/permissions.ts`, with the form `<module>:<action>` or
      `<module>:<feature>:<action>`.
- [ ] `SOP decisions` lists each choice with its rule ID.
- [ ] A module that touches money, stock, permissions, imports, exports, or scoped data has an
      `Abuse cases` table, and each row names its rule ID and test (T11).
- [ ] The Postman collection and the UIT document match the change, or the plan records N/A.
- [ ] A module with new models has the `Normalization` table in `data.md`, and a `Reference check` when it used another schema.
- [ ] Links between files resolve.
