# Plan: SSO per-app permission catalog

Date: 2026-11-20 · Branch: `feature/sso-multi-app` (flow §2.0) · Tier: Full
Modules: [sso](../modules/sso/README.md), [rbac](../modules/rbac/ui.md), [integration-client](../modules/sso/ui.md) (SSO part)

## Change brief

The app access key and the satellite permission keys move from code to data, so a new satellite
app or a new key needs no ERP release (`docs/modules/sso/README.md` → "Change 2026-11-20"). ERP
sets the access key `sso:<code>:access` once when SSO turns on, and refuses a code that is an ERP
key prefix (BR6, BR23). Each SSO client gets an app permission catalog, replaced by a manifest file
upload with a preview and a version check (BR22, BR24–BR28). The ID token, the Jabatan save, the
BR21 session end, and the Hak Akses editor read the catalog instead of the static registry (BR18,
BR21, BR29). A migration moves the 8 `drp:*` keys into data with the same strings, so DRP needs no
change (BR30). Design: `docs/modules/sso/` README (BR6, BR18, BR21–BR30, AC9b, AC25, AC36,
AC37–AC55, AB11–AB17), `ui.md`, `api.md`, `data.md`, `flow.md`; `docs/modules/rbac/ui.md`, `api.md`;
ADR 0006 Addendum 2026-11-20. DESIGN review `APPROVED` at `755b946bd` (3 rounds).
Non-goals: a catalog push API, customer login, public clients, permissions per account, a change in
the DRP repo.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA. Solo mode: one holder.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | done (discovery, `ui.md` requirements) | Ready 2026-11-20 (`a0dd4d2f5`); DESIGN review `APPROVED` | ARC (Mikael) |
| ARC | Mikael | T1–T3, T9, T17–T18 | Start bundle approved; `self-review ARC`; contract SHA (T1) with the shared gate and both type checks green; T9 after both merges (new contract SHA); records | BE, FE (Mikael); after T18: QA (Mikael) |
| BE | Mikael | T4–T8, T10–T11 | `be` tasks in the ledger, API tests and type check green, security evidence, CODE track review `APPROVED`, track merged | ARC (Mikael) |
| FE | Mikael | T12–T16 | `fe` tasks in the ledger, web tests and type check green, security evidence, CODE track review `APPROVED`, track merged | ARC (Mikael) |
| QA | Mikael | T19–T22 | CODE branch review `APPROVED`, QA report PASS, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (model `IntegrationSsoPermission`; `IntegrationClient.sso_catalog_version`, `sso_catalog_updated_at`; unique `sso_access_permission`), `apps/api/prisma/migrations/<ts>_sso_permission_catalog/migration.sql` (table, columns, CHECK on `level`, precondition + unique index, see N4), `apps/api/prisma/migrations/<ts+1>_sso_drp_catalog_seed/migration.sql` (hand-made data migration, L072), `apps/api/src/test/setup.ts` (`resetDatabase()` order), `apps/api/src/test/migration/sso-catalog.migration.test.ts`, `packages/shared/src/integration/client/catalog/catalog.schema.ts` and `catalog.schema.test.ts` (manifest shape and checks, catalog item, catalog response, preview response, apply request and response), `packages/shared/src/integration/client/client.schema.ts` and `client.schema.test.ts` (request without `sso_access_permission`), `packages/shared/src/rbac/permission/permission.schema.ts` and its test (additive `level`, `depends_on`, `app`, `retired`), `packages/shared/src/rbac/satellite.ts` and `satellite.test.ts` (access key parser with underscore; reserved SSO codes from the static registry), `packages/shared/src/index.ts` if it re-exports; caller fixes for the removed request field (solo rule, flow §6.2 step 4): `apps/api/src/modules/application/integration-client/integration-client.service.ts` (`updateSso`: stop reading the field; write `sso:<code>:access` when null), `apps/web/src/features/integration-client/components/sso-settings-dialog.tsx`, `apps/web/src/features/integration-client/integration-client-form.schema.ts`, `apps/web/src/test/integration-client/integration-client.sso.form.test.ts`, `sso-settings-dialog.test.tsx` | `backend-database`, `backend-module`, `backend-auth`, `backend-testing` | D01, D02, D11, H01, H06, H07, S11 | One contract-lock commit (L111). Two phases (`orchestrator` O4): schema edit → `migrate diff` by the main session → SQL reviewed (no unintended `DROP`). Fails first: `cd packages/shared && bun test src/integration/client src/rbac`: manifest refusals of AC39, AC40, AC42 (prefix, access key, duplicate, unknown dependency, cycle, 201 keys, 101 characters, `app` ≠ code); `sso:my_app:access` → prefix `my_app:` (AC53); `purchase`, `sso`, `system` are reserved codes (AC37 input). `bun run --cwd apps/api test:migration` with `sso-catalog.migration.test.ts`: seed of the 8 DRP keys with levels and dependencies (AC36), no `roles` row changed and the DRP claim input equal before and after (AC50), two clients with `sso:drp:access` → migration error (A-8). Then `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (after `bun run --cwd apps/api build`) | T2 |
| T2 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: every BR6, BR18, BR21–BR30 and every AC9b, AC25, AC36, AC37–AC55 maps to a Verification; every new endpoint has a consumer in `ui.md` | – |
| T3 | contract | ARC | hand-off | – | none (hand-off) | – | T1 commit = contract SHA in Execution Context; worktrees `-be`, `-fe` from it; next BE and FE (Mikael) | T1 |
| T4 | be | BE | service | `apps/api/src/modules/application/integration-client/sso-catalog/sso-catalog.schema.ts` (re-export), `sso-catalog.service.ts` (read, preview diff, apply: N1), `apps/api/src/test/integration-client/sso-catalog.service.test.ts`, `sso-catalog.race.test.ts` | `backend-database`, `backend-testing`, `backend-security-review` | A04, A05, D09, D11, D12, D14, S02, S10 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/integration-client/sso-catalog.service.test.ts src/test/integration-client/sso-catalog.race.test.ts`: AC38 (2 added), AC39–AC40 (refused, catalog unchanged), AC42 (BR25: 200 ok, 201 refused), AC43 (held key retired, no logout job), AC44 (revived), AC47 (one activity row; equal upload unchanged, no row), AC48 (parallel applies at one version: one 409, no mix), AC54 (held-lock race with a Jabatan save: never removed while held), AC55 (unheld removed, held retired, later purge) | T3 |
| T5 | be | BE | endpoint | `sso-catalog.controller.ts`, `sso-catalog.route.ts` (GET catalog, POST preview, PUT apply; `validate`, `requirePerm`, body limit 512 KiB), `apps/api/src/modules/application/integration-client/integration-client.route.ts` (mount), `apps/api/src/test/integration-client/sso-catalog.route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, S01, S02, S11, H01 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/integration-client/sso-catalog.route.test.ts`: 401 without a token and 403 without `system:integration:manage` for preview and apply, 403 without `system:integration:read` for GET (AC41); 404 for an unknown client and a client without an access key (A-1); 413 above 512 KiB (AB16); 409 on a stale `catalog_version` (AC48); activity row on a changing apply (AC47); `bun run --cwd apps/web typecheck` after `bun run --cwd apps/api build` | T4 |
| T6 | be | BE | service | `apps/api/src/modules/application/integration-client/integration-client.service.ts` (BR6 set once, BR23 reserved code), `apps/api/src/test/integration-client/integration-client.sso.test.ts` | `backend-endpoint`, `backend-testing` | S02, H06 | Fails first (BR23 part): `cd apps/api && NODE_ENV=test bun test --serial src/test/integration-client/integration-client.sso.test.ts`: `purchase` and `sso` refused with a field error on `sso_enabled`, `ecommerce` accepted with `sso:ecommerce:access` (AC37, AC9b); SSO off then on keeps `sso:drp:access` (AC9b). The BR6 write came with T1: break it once and see the AC9b test fail (L009) | T3 |
| T7 | be | BE | service | `apps/api/src/modules/oidc/token/token.service.ts` (claim from active catalog keys, N2), `apps/api/src/test/oidc/oidc.fixture.ts` (default access key `sso:<code>:access`; catalog rows per client), `apps/api/src/test/oidc/token.test.ts`, `session-lock.race.test.ts`, `logout.race.test.ts`, `role-edit-exchange.race.test.ts`, `apps/api/src/test/me/sso/sso.service.test.ts`, `sso.route.test.ts` (fixture callers) | `backend-auth`, `backend-testing` | S01, S05, T02 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/oidc src/test/me/sso`: AC43 claim `["ecommerce:order:read"]` after a retire, AC44 both keys after revive, AC46 (BR27) no Jabatan holds a new key and `is_system` without catalog keys → `[]`, AC53 `my_app` claim; AC23, AC24, AC34, AC35 rewritten on catalog rows stay green; every oidc and me/sso test green with the new fixture | T3 |
| T8 | be | BE | service, endpoint | `apps/api/src/modules/application/rbac/permission/permission.service.ts` (new: static keys + access keys + catalog keys with metadata), `permission.controller.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts` (BR29 validation after `RBAC_GRANT`, N3; BR21 prefixes from client access keys; delegation on every key), `apps/api/src/test/rbac/permission.route.test.ts`, `apps/api/src/test/rbac/role.route.test.ts` | `backend-auth`, `backend-endpoint`, `backend-testing` | A08, D09, D14, S01, S10 | Fails first: `cd apps/api && NODE_ENV=test bun test --serial src/test/rbac`: permission list has one item per access key and per catalog key with `app`, `level`, `depends_on`, `retired` (AC49 API part, AC25 data); role save accepts an active catalog key, refuses `drp:unknown` (AC26) and a newly added retired key, keeps a held retired key (AC45); a direct `PUT` by an actor without `ecommerce:order:refund` that adds it → 403 from the delegation rule (`apps/api/src/lib/rbac/role-assignment.ts:115-127`, BR29, review r1 F3); removing `my_app:report:read` ends the `my_app` sessions (AC53, BR21); AC27 still green | T3 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE`; security evidence `docs/reviews/2026-11-20-sso-multi-app-be-security.md` (`Status: PASS`) covering AB11–AB17; API type check and the affected tests green | T4, T5, T6, T7, T8 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | CODE track review loop (cap 5); merge `-be`; next ARC (Mikael). BE stops | T10 |
| T12 | fe | FE | api-client | `apps/web/src/features/integration-client/integration-client.service.ts`, `integration-client.queries.ts`, `use.integration-client.ts` (catalog read, preview, apply; `useForm*` hooks with `<ResponseDTO, ApiClientError, RequestDTO>`), `apps/web/src/features/rbac/permission/permission.service.ts` (typed by the extended DTO), `apps/web/src/test/integration-client/integration-client.sso-catalog.service.test.ts`, `use.integration-client.sso-catalog.test.tsx` | `frontend-api-client`, `frontend-testing`, `file-upload` | FA02, FT02, FQ07 | Fails first: `bun run --cwd apps/web test:logic src/test/integration-client`: exact `apiFetch` calls for GET catalog, POST preview, PUT apply with `catalog_version`; apply invalidates the catalog and the detail query; 409 and 422 surface as `ApiClientError` | T3 |
| T13 | fe | FE | ui, form | `apps/web/src/features/integration-client/components/sso-catalog-section.tsx`, `sso-catalog-upload-dialog.tsx`, `sso-catalog.file.ts` (read file, parse JSON, size check, build the download file, N5), `sso-section.tsx` (mount the part), `sso-settings-dialog.tsx` (read-only access key, BR23 field error), `apps/web/src/test/integration-client/sso-catalog-section.test.tsx`, `sso-catalog-upload-dialog.test.tsx`, `sso-catalog.file.test.ts`, `sso-settings-dialog.test.tsx`, `sso-section.test.tsx` | `frontend-design`, `frontend-ui`, `frontend-forms`, `file-upload`, `frontend-testing` | FF01, FU01, FS01, DS-F04, DS-M01, DS-W04, DS-N01 | Fails first: `bun run --cwd apps/web test:logic src/test/integration-client/sso-catalog.file.test.ts` (non-JSON refused, size over 512 KiB refused, download file equals the manifest shape of the active rows); `bun run --cwd apps/web test:ui src/test/integration-client`: preview shows the five lists and counts (AC43, AC55), "Terapkan" disabled on an equal file (AC47), 422 details listed (AC39), 409 shows "Pratinjau ulang" (AC48), empty state, read-only access key and BR23 error (AC9b, AC37), manage buttons hidden without `system:integration:manage`; visual: `/integration-client/$code` SSO part | T12 |
| T14 | fe | FE | ui | `apps/web/src/features/rbac/permission/permission-scopes.ts` (remove the static scopes `sso` and `drp`; one scope per `app` item), `apps/web/src/features/rbac/role/permission-selection.ts` (level and dependencies from the item metadata), `apps/web/src/features/rbac/role/components/permissions-dialog.tsx` (`delegable` from the API list), `permission-scope-panel.tsx` (retired badge), `apps/web/src/test/rbac/permission-scopes.test.ts`, `permission-selection.test.ts`, `permission-scope-panel.test.tsx`, `permissions-dialog.test.tsx` | `frontend-auth`, `frontend-ui`, `frontend-testing` | FS01, FA02, DS-W01 | Fails first: `bun run --cwd apps/web test:logic src/test/rbac`: two `app` items make two scopes named by the client name, access key first (AC49, AC25); ticking `ecommerce:order:refund` auto-adds `ecommerce:order:read`, an untick of the read key lists the refund key first, a key the actor lacks is blocked (AC52); a retired key can be unticked, not ticked (AC45); `bun run --cwd apps/web test:ui src/test/rbac`; `bun run check:parity` (warnings only in this worktree). The rbac tests build their items as API-shaped fixtures; none reads `drp:` or `sso:` keys from `getAllPermissions()` (today `permission-scopes.test.ts:72-99`, `permission-scope-panel.test.tsx:71`), so T9 does not break them | T3 |
| T15 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; security evidence `docs/reviews/2026-11-20-sso-multi-app-fe-security.md` (`Status: PASS`): file read without `innerHTML`, no storage, no token in URLs; web gate and the affected tests green | T13, T14 |
| T16 | fe | FE | hand-off | – | none (hand-off) | – | CODE track review loop (cap 5); merge `-fe`; next ARC (Mikael). FE stops | T15 |
| T9 | contract | ARC | shared contract | `packages/shared/src/rbac/permissions.ts` (remove modules `sso` and `drp`), `permission-levels.ts`, `permission-dependencies.ts`, `satellite.ts` (remove `registryKeysWithPrefix`), their tests, `packages/shared/src/integration/client/client.schema.ts` (remove `SSO_ACCESS_PERMISSION_KEYS`) and its test, `apps/api/src/test/arch/satellite-permission.arch.test.ts` (N6) | `backend-auth`, `backend-testing` | H06, S01 | Runs on `feature/sso-multi-app` after the `-be` and `-fe` merges (O7, N8). Fails first: `cd packages/shared && bun test src/rbac`: no static key starts with `drp:` and none equals `sso:*:access` (AC51); `bun run --cwd apps/api check:arch` with the new arch test (AC28, BR19); `bun run --cwd packages/shared gate`; `cd apps/api && NODE_ENV=test bun test --serial src/test/oidc src/test/rbac src/test/integration-client`; `bun run --cwd apps/web test:logic src/test/rbac`; `bun run --cwd apps/web test:ui src/test/rbac`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. Commit = new contract SHA in Execution Context | T11, T16 |
| T17 | docs | ARC | docs | `docs/modules/sso/` (statuses `implemented`, plan link), `docs/modules/rbac/ui.md`, `api.md`, `docs/architecture/0006-erp-oidc-provider.md` (addendum status), `docs/product-context.md:38-40` (terms "katalog izin aplikasi", "manifest"; DRP keys as data, A-7), `docs/integration/sso.md` (manifest file for satellite developers), `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (3 catalog requests) | `module-documentation` | – | `bun scripts/check-parity.ts --strict`; `bun run --cwd apps/api postman:validate`; statuses `implemented`; committed before the CODE branch review | T9 |
| T18 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; CODE branch review loop (cap 5); next QA (Mikael). ARC stops | T17 |
| T19 | qa | QA | black box | `docs/qa/2026-11-20-sso-multi-app.md` → Black box | `backend-testing`, `frontend-testing` | – | One BB case per AC9b, AC25, AC36, AC37–AC55 (README QA scope) with negative, boundary, and permission cases, plus the loading, error, and empty states of `ui.md` (L192); DRP regression: AC23, AC24, AC34, AC35 on the migrated catalog; browser only after the user says yes | T18 |
| T20 | qa | QA | white box | same file → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR6, BR18, BR21–BR30 with `path:line` and its test; security evidence files PASS; CODE branch review `APPROVED` | T18 |
| T21 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA` | T19, T20 |
| T22 | qa | QA | hand-off | same file → Sign-off | none (hand-off) | – | Sign-off (solo: the user signs the black box part at the end stop); `branch-finish`; finish = stop before push | T21 |

T1 is the contract lock (one commit). T9 is the one contract change after the lock (N8). T6 depends only on T3 because T1 already wrote the BR6
behavior; T6 adds BR23 and the tests.

Notes (decisions a skill template cannot show):
- N1 (apply, BR26, BR28, D14): one transaction: `takeLock(tx, RBAC_GRANT)` (`apps/api/src/lib/rbac/locks.ts`,
  as `role.service.ts:163`) → `SELECT … FROM integration_clients WHERE code = … FOR UPDATE` →
  compare `sso_catalog_version` (409) → one query for the absent keys that any `roles.permissions`
  holds (`permissions && <absent keys>`, no query per key) → insert added, retire held, delete
  unheld (and every retired key no Jabatan holds), clear `retired_at` of listed keys, update
  changed → version + 1, `sso_catalog_updated_at` → activity log row with the counts after the
  commit (only when changed). The preview runs the same diff without the lock and returns the
  version it read.
- N2 (claim, BR18): one indexed read per token: the active catalog keys of the audience client
  that the Jabatan holds. No registry filter.
- N3 (Jabatan save, BR29): inside the existing transaction, after `RBAC_GRANT`: static keys pass
  by `isValidPermissionKey`; for the rest, one query of the client access keys and one of the
  catalog rows by key. A retired key passes only when the current row already holds it.
- N4 (migration, A-8, BR30): folder 1 runs a `DO` block that raises an exception naming the
  codes when two clients hold `sso:drp:access`, then creates the unique index, the table, the
  columns, and the CHECK. Folder 2 inserts the 8 `drp:*` rows (key, description, group, level,
  `depends_on` copied from `permissions.ts:198-206`, `permission-levels.ts:187-195`,
  `permission-dependencies.ts:163-171` at the contract commit) for the client with
  `sso:drp:access`, when one exists. It writes no `roles` row. Rollout: run the A-8 query of
  `data.md` on production before `migrate deploy`; the production database is never reset.
- N5 (file, Q34, `file-upload`): the browser reads the file with `file.text()`, refuses a file
  over 512 KiB or a non-JSON text, and sends the parsed object as JSON. ERP stores no file and
  uses no S3. The backend side of `file-upload` does not apply: the API receives a JSON body.
- N6 (BR19): static keys can no longer carry a satellite prefix, so the arch test asserts that
  the static registry has no `drp:` key and no `sso:*:access` key, and that `requirePerm` and
  `requireAnyPerm` still take only `PermissionKey` values.
- N8 (review r1 F1, flow §6.2): the removal of the static `sso` and `drp` registry entries is a
  contract change. The `be` track needs the catalog code first (T4–T8), and the `fe` track builds
  on the T1 SHA, so T9 runs after both tracks merge, on the plan branch, by the contract owner
  (`ARC`, Main executor). No `fe` pause is needed: the `fe` track is settled, and no web source
  imports a removed symbol (grep 2026-11-20: only the rbac tests that T14 rewrites). The CODE
  branch review covers T9.
- N9 (be security F3, accepted 2026-11-20): T9 also edits `packages/shared/src/integration/client/catalog/catalog.schema.ts`
  and its test: `description` and `group` refuse control characters (422 with the key). Verification:
  `cd packages/shared && bun test src/integration/client` fails first on a description with `\u0007`.
- N7 (DRP repo): no change on the release day (BR30). The DRP script that writes its manifest
  file is a separate DRP change (A-4); `docs/integration/sso.md` documents the format.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract (T1, T9) | `claude:sonnet` (Main executor) | `feature/sso-multi-app` (T9 after both merges) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/setup.ts`, `apps/api/src/test/migration/sso-catalog.migration.test.ts`, `packages/shared/src/integration/client/`, `packages/shared/src/rbac/permission/`, `packages/shared/src/rbac/satellite.ts`, `satellite.test.ts`, `packages/shared/src/index.ts`; caller fixes only: `apps/api/src/modules/application/integration-client/integration-client.service.ts`, `apps/web/src/features/integration-client/components/sso-settings-dialog.tsx`, `apps/web/src/features/integration-client/integration-client-form.schema.ts`, `apps/web/src/test/integration-client/integration-client.sso.form.test.ts`, `sso-settings-dialog.test.tsx` (no route, flow §6.2). T9: `packages/shared/src/rbac/`, `packages/shared/src/integration/client/client.schema.ts` and its test, `apps/api/src/test/arch/satellite-permission.arch.test.ts` | every other path |
| be (T4–T8) | `claude:sonnet` (Main executor, solo) | `feature/sso-multi-app-be` from the contract SHA | `apps/api/src/modules/application/integration-client/`, `apps/api/src/modules/oidc/token/`, `apps/api/src/modules/application/rbac/permission/`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/test/integration-client/`, `apps/api/src/test/oidc/`, `apps/api/src/test/me/sso/`, `apps/api/src/test/rbac/` | `apps/web/`, `packages/`, `docs/` |
| fe (T12–T14) | `claude:sonnet` | `feature/sso-multi-app-fe` from the contract SHA | `apps/web/src/features/integration-client/`, `apps/web/src/app/(application)/integration-client/`, `apps/web/src/features/rbac/`, `apps/web/src/test/integration-client/`, `apps/web/src/test/rbac/`; frontend wiring (§6.3): `apps/web/src/features/rbac/permission/permission-scopes.ts` | `apps/api/`, `packages/`, `docs/` |
| docs (T17–T18) | this session (orchestrator) | `feature/sso-multi-app`, after both merges | `docs/`, the Postman collection, the ledger | `apps/*/src/`, `packages/` |
| qa (T19–T22) | QA holder session | `feature/sso-multi-app`, after T18 | `docs/qa/2026-11-20-sso-multi-app.md`, its review records, the ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `1` (Full execution; start bundle approved by the user 2026-11-20)
- Transport: `orca`
- Orchestrator: `claude:claude-opus-5-5` (this session)
- Doc author: `claude:claude-opus-5-5`
- Doc reviewer: `codex:gpt-6-luna`, effort high
- Main executor (contract and be): `claude:sonnet` (user, start-feature step 4, 2026-11-20)
- Parallel executors: `be = claude:sonnet (Main executor, solo); fe = claude:sonnet` (user, 2026-11-20)
- Code reviewer: `codex:gpt-6-luna`, effort high
- Review cap: 5 per stage (Full)
- Cost cap per Claude worker launch: none (user, O3 2026-11-20: Orca transport has no cost cap, `transports.md` §3; the USD 15 answer of step 4 is void)
- Finish: stop before push
- GitHub tracking: yes
- Team mode: solo
- Positions: SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael
- QA report: `docs/qa/2026-11-20-sso-multi-app.md` (README QA scope, change 2026-11-20: AC9b, AC25, AC36, AC37–AC55; BR6, BR18, BR21–BR30)
- Contract SHA: `7170faf3d` (T1); after the lock: `2aa0604fb` (T9, N8)
- Fork SHA (track worktrees start here): `0a028dbbd`
- Base commit: `6c6726829`
- Environment per track (O3, 2026-11-20): contract (this worktree `~/orca/workspaces/ERP-FLAMBOYAN/SSO`): `.env` `flamboyan_ssomulti_contract`, `REDIS_DB` 8; `.env.test` `flamboyan_ssomulti_contract_test`, `REDIS_DB` 9. be worktree `~/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-ssomulti-be`: `.env` `flamboyan_ssomulti_be`, `REDIS_DB` 10; `.env.test` `flamboyan_ssomulti_be_test`, `REDIS_DB` 12. fe worktree `...-ssomulti-fe`: Vitest only. API port 3000 only in the orchestrator's O7 checks. Redis indexes checked empty (`redis-cli dbsize` = 0) and unused by any local `.env` (L105)

## GitHub

Filled by `github-tracking` after the approval.

- Milestone: #25
- Issues: contract #382, be #383, fe #384, docs #385, qa #386
- Branch cleanup: ask after merge (`delete_branch_on_merge` is off, `POLICY.md:41`)

## Ledger

| Date | Stage | Task | Agent:model | Exit | Evidence |
|---|---|---|---|---|---|
| 2026-11-20 | self-review SA | – | claude:claude-opus-5-5 | pass: every BR22–BR30 has an AC (AC37–AC55); rejecting rules have negative ACs (AC37, AC39–AC42, AC45); every `ui.md` element names its source | `docs/modules/sso/README.md`, `ui.md` at `a0dd4d2f5`, `f650ce5ab` |
| 2026-11-20 | review-DESIGN | r1 | codex:gpt-6-luna high | REVISE @f650ce5ab, 1 high + 3 medium | docs/reviews/2026-11-20-sso-multi-app-design-r1.md |
| 2026-11-20 | review-DESIGN | r2 | codex:gpt-6-luna high | REVISE @22cf33dd9, 1 high (outside delta) | docs/reviews/2026-11-20-sso-multi-app-design-r2.md |
| 2026-11-20 | review-DESIGN | r3 | codex:gpt-6-luna high | APPROVED @755b946bd, 0 open | docs/reviews/2026-11-20-sso-multi-app-design-r3.md |
| 2026-11-20 | self-review ARC | T2 | claude:claude-opus-5-5 | pass: BR6, BR18, BR21–BR30 and AC9b, AC25, AC36, AC37–AC55 each map to T1, T4–T9, T12–T14, or T19; the 3 catalog endpoints have consumers (`ui.md` part "Katalog izin aplikasi", Upload dialog); registry consumers grepped (L202) | this plan at 361fa2f4b (PLAN review APPROVED at 5739f452e) |
| 2026-11-20 | review-PLAN | r1 | codex:gpt-6-luna high | REVISE @361fa2f4b, 3 medium | docs/reviews/2026-11-20-sso-multi-app-plan-r1.md |
| 2026-11-20 | review-PLAN | r2 | codex:gpt-6-luna high | APPROVED @5739f452e, 0 open | docs/reviews/2026-11-20-sso-multi-app-plan-r2.md |
| 2026-11-20 | start bundle | – | user | approved: module docs at 755b946bd + plan at 9a8f3a404; mode 1 | this plan |
| 2026-11-20 | O3 probe | worker | claude:sonnet (Claude 2.1.311, Orca 1.4.265, run_a345283836ec, ctx_c075d1832df3) | pass: two commits (05fbac85d, e108bb6c8), `bun --version` 1.3.14, `pg_isready` and `redis-cli ping` ok, no file left, `worker_done` sent | throwaway worktree, removed |
| 2026-11-20 | contract | T1 | claude:sonnet (orca, ctx_256363b02a26 phase A, ctx_6381a88ccb0c phase B) | succeeded @7170faf3d: phase A schema (validate 0); orchestrator `migrate diff` → folder 1 (no DROP); phase B: A-8 precondition, level CHECK, DRP seed folder 2, shared catalog contract, caller fixes; RED → GREEN per test group; 12 Verification commands 0. Orchestrator: both migration checksums equal `_prisma_migrations`; `bun test src/integration/client src/rbac` 144 pass; `test:migration` 278 pass; transcript scan clean. Known red until T6: 3 tests in `apps/api/src/test/integration-client/integration-client.sso.test.ts` send the removed request field | commit 7170faf3d |
| 2026-11-20 | hand-off | T3 | orchestrator | contract SHA 7170faf3d; worktrees -be, -fe from the fork SHA (this records commit) | this plan |
| 2026-11-20 | launch | T4–T8, T10 | claude:sonnet (orca, ctx_9ffa6c8d6654, worktree ERP-FLAMBOYAN-ssomulti-be) | running | /tmp/sso-multi-app/spec-be.txt |
| 2026-11-20 | launch | T12–T14, T15 | claude:sonnet (orca, ctx_ae0f2c9a3d77, worktree ERP-FLAMBOYAN-ssomulti-fe) | running | /tmp/sso-multi-app/spec-fe.txt |
| 2026-11-20 | fe | T12–T14 | claude:sonnet (orca, ctx_ae0f2c9a3d77) | succeeded @727952846 (T12 6973e4d5a, T13 d1b9add61, T14 727952846): web gate, test:ui, parity, verify-greps 0; orchestrator reran `test:logic src/test/rbac src/test/integration-client` → 206 pass; tests assert behavior (no `typeof`-only), rbac tests read no static `drp:`/`sso:` key; transcript scan clean | commits |
| 2026-11-20 | security | T15 | claude:sonnet | PASS @e81a71553, 0 findings | docs/reviews/2026-11-20-sso-multi-app-fe-security.md (fe branch) |
| 2026-11-20 | self-review FE | T15 | claude:sonnet | pass: frontend-security-review checklist, 5 entry points, OWASP coverage, 0 findings; web gate, test:ui, greps green | docs/reviews/2026-11-20-sso-multi-app-fe-security.md at e81a71553 (fe branch; ledger row added 2026-11-21 after QA final review r1 F1) |
| 2026-11-20 | launch | review-CODE fe r1 | codex:gpt-6-luna high (cli read-only, 2 slices) | running @e81a71553 | /tmp/sso-multi-app/code-fe-{A,B}-r1.spec |
| 2026-11-20 | review-CODE fe | r1 | codex:gpt-6-luna high | APPROVED @e81a71553 (slices A and B), 0 open | docs/reviews/2026-11-20-sso-multi-app-code-fe-r1.md |
| 2026-11-20 | hand-off | T16 | orchestrator | fe track settled; merge in O7 | – |
| 2026-11-20 | be | T4–T8 | claude:sonnet (orca, ctx_9ffa6c8d6654) | checkpoint @806bd37cf (T4 1f2684178, T5 d8d6b7781 + f36f672da, T6 1846469d0, T7 0c235e56b, T8 34e2843e5): API gate 0; 507 tests pass (integration-client, oidc, me/sso, rbac); parity 0 | commits |
| 2026-11-20 | security | T10 | claude:sonnet | OPEN @806bd37cf: 5 should-fix. F1 accepted (fix in continuation); F2 rejected (BR14 design, outbox J02 out of scope); F3 accepted → T9 (shared schema refuses control characters in description and group, N9); F4, F5 accepted as low risk, no change | docs/reviews/2026-11-20-sso-multi-app-be-security.md (be branch) |
| 2026-11-20 | launch | be continuation | claude:sonnet (orca, ctx_d6c87253bc38) | running | /tmp/sso-multi-app/spec-be-cont.txt |
| 2026-11-20 | be | continuation | claude:sonnet (orca, ctx_d6c87253bc38) | succeeded @f2985e193 (fix 7de70f613: preview on one RepeatableRead snapshot, race test RED → GREEN; evidence f2985e193 Status PASS); API gate 0; 508 tests pass; parity 0. Orchestrator reran sso-catalog race + service + token tests → 51 pass; transcript scan clean | commits |
| 2026-11-20 | self-review BE | T10 | claude:sonnet | pass: security checklist, AB11–AB17 mapped to tests, F1 fixed, F2 rejected, F3 → T9, F4 F5 low | docs/reviews/2026-11-20-sso-multi-app-be-security.md at f2985e193 (be branch; F4 line updated at 51483d31a, Q36 line at c03641e27) |
| 2026-11-20 | launch | review-CODE be r1 | codex:gpt-6-luna high (cli read-only, 3 slices) | running @f2985e193 | /tmp/sso-multi-app/code-be-{A,B,C}-r1.spec |
| 2026-11-20 | review-CODE be | r1 | codex:gpt-6-luna high | REVISE @f2985e193: A APPROVED, B APPROVED, C 1 medium (F1 S22 no hard take) | docs/reviews/2026-11-20-sso-multi-app-code-be-r1.md |
| 2026-11-20 | launch | be fix CODE r1 F1 | claude:sonnet (orca, ctx_96a81cc71e37) | running | /tmp/sso-multi-app/spec-be-fix1.txt |
| 2026-11-20 | be fix | CODE r1 F1 | claude:sonnet (orca, ctx_96a81cc71e37) | succeeded @51483d31a (fix ebdef4b02, evidence 51483d31a): new test 2 fail → pass; 511 tests, gate, parity 0; orchestrator reran permission.route.test → 10 pass | commits |
| 2026-11-20 | review-CODE be | r2 | codex:gpt-6-luna high | REVISE @51483d31a, 1 medium (quadratic bucket copy) | docs/reviews/2026-11-20-sso-multi-app-code-be-r2.md |
| 2026-11-20 | be fix | CODE r2 F1 | claude:sonnet (orca, ctx_d33974449464) | succeeded @0b9d3fca6: push into bucket; 511 tests, gate, parity 0 | commit 0b9d3fca6 |
| 2026-11-20 | review-CODE be | r3 | codex:gpt-6-luna high | APPROVED @0b9d3fca6, 0 open | docs/reviews/2026-11-20-sso-multi-app-code-be-r3.md |
| 2026-11-20 | hand-off | T11 | orchestrator | be track settled; merge in O7. Lesson L203 (be CODE r1/r2) | docs/lessons/L203-list-read-hard-take.md |
| 2026-11-20 | merge | O7 | orchestrator | `git merge --no-ff` -be → 0496f15ac, -fe → 947c8d838; no conflict | commits |
| 2026-11-20 | contract | T9 | claude:sonnet (orca, ctx_5ab8239cf81a) | succeeded @2aa0604fb: static `sso`/`drp` modules, levels, dependencies, `registryKeysWithPrefix` removed; N9 control characters refused; N6 arch test; RED → GREEN; 8 Verification commands 0. Incident: the worker ended its turn without `worker_done` (Orca escalation `stopReason=finished`); the orchestrator read its transcript, reran `bun test src/rbac src/integration/client` → 130 pass and `check:arch` → 33 pass, grep of removed symbols clean, then stopped the worker | commit 2aa0604fb |
| 2026-11-20 | docs | T17 | claude:claude-opus-5-5 (orchestrator) | module docs `implemented`; rbac docs; ADR 0006 addendum status; `docs/product-context.md` terms (A-7); `docs/integration/sso.md` catalog section; PRD row `implemented`; Postman 3 catalog requests + SSO settings body (`postman:validate` ✓) | this commit |
| 2026-11-20 | verify | O7 baseline backend | orchestrator | FAIL @4d198e077 at step test: 6486 pass, 1 fail (`permission.route.test.ts:119`, a shared `logger.warn` spy from `request.logger.test.ts:14` carries 194 earlier calls); bun, prisma, migrate, conventions (0 error, 1 warn R007 existing), arch, typecheck, shared ✅; parity, web, security not reached | /tmp/sso-multi-app/backend-verify.log |
| 2026-11-20 | launch | be fix O7 test | claude:sonnet (orca, ctx_148fe04adda9) | running | /tmp/sso-multi-app/spec-be-fix3.txt |
| 2026-11-20 | be fix | O7 test | claude:sonnet (orca, ctx_148fe04adda9) | succeeded @7613f08f5: `warn.mockClear()` after each `spyOn`; RED (two files in one process, exit 1) → GREEN 14 pass; rbac 147 pass; API gate 0. Merged into the plan branch. Lesson L204 | commit 7613f08f5, docs/lessons/L204-clear-shared-spy.md |
| 2026-11-20 | verify | O7 baseline backend | orchestrator | PASS @ad0136e0d: bun, prisma, migrate (dev + test), conventions (0 error, 1 warn R007 existing), arch, typecheck, shared (1610 pass), test (6487 pass, 0 fail), parity --strict, web typecheck, check:security PASS (merge-base origin/main); migration-test reused from T1 (278 pass @7170faf3d, migrations unchanged since); bun audit skipped (no dependency change) | /tmp/sso-multi-app/backend-verify-2.log |
| 2026-11-20 | verify | O7 baseline frontend | orchestrator | PASS @ad0136e0d: contract steps reused from backend-verify (same commit); web check 0 error, 2 warn (F003 forecast columns, F005 SSO form schema; both on origin/main); test:logic 3024 pass; test:ui 2132 pass; route tree unchanged; verify-greps 6a–6i no hit (1330 added lines); check:security reused; build skipped (no route, config, or dependency change); bun audit skipped | /tmp/sso-multi-app/frontend-verify.log |
| 2026-11-20 | launch | review-CODE branch r1 | codex:gpt-6-luna high (cli read-only, 4 slices) | running @ad0136e0d (diff f39047eef..ad0136e0d) | /tmp/sso-multi-app/branch-{1..4}.spec |
| 2026-11-20 | review-CODE branch | r1 | codex:gpt-6-luna high | REVISE @ad0136e0d: 3 medium (BR6 key on SSO off; S22 catalog reads; BR29 copy of retired keys), 3 low; user decision Q36 | docs/reviews/2026-11-20-sso-multi-app-code-branch-r1.md |
| 2026-11-20 | launch | be fix branch r1 | claude:sonnet (orca, ctx_97c15d8cd949) | running; be branch fast-forwarded to 69117ea22 | /tmp/sso-multi-app/spec-be-fix4.txt |
| 2026-11-20 | launch | fe fix branch r1 | claude:sonnet (orca, ctx_e45122a3b925) | running; fe branch fast-forwarded to 69117ea22 | /tmp/sso-multi-app/spec-fe-fix1.txt |
| 2026-11-20 | fe fix | branch r1 slice 3 F1 | claude:sonnet (orca, ctx_e45122a3b925) | succeeded @8dfcf3f27: RED → GREEN; web gate 0 (3025); test:ui rbac 18; greps no hit; orchestrator reran use.permission-editor → 16 pass | commit 8dfcf3f27 |
| 2026-11-20 | be fix | branch r1 slice 1 F1, slice 2 F1 | claude:sonnet (orca, ctx_97c15d8cd949) | succeeded @c03641e27 (06c28efc4 BR6, c03641e27 BR25 cap 1000): RED → GREEN; 515 pass; gate, parity 0. Token, role save, and permission list readers stay bounded (filtered by key lists; catalog ≤ 1000 by invariant; list capped) | commits |
| 2026-11-20 | merge + checks | branch r1 fixes | orchestrator | merged @77ceca327; affected checks: 515 API tests pass, API gate 0 error, web gate 3025 pass, parity 0 | – |
| 2026-11-20 | launch | review-CODE branch r2 | codex:gpt-6-luna high | running @77ceca327 (delta ad0136e0d..77ceca327) | /tmp/sso-multi-app/branch-r2.spec |
| 2026-11-20 | review-CODE branch | r2 | codex:gpt-6-luna high | REVISE @77ceca327, 1 medium (422 lists only 50 held keys) | docs/reviews/2026-11-20-sso-multi-app-code-branch-r2.md |
| 2026-11-20 | launch | be fix branch r2 | claude:sonnet (orca, ctx_49fa2a15ee26) | running | /tmp/sso-multi-app/spec-be-fix5.txt |
| 2026-11-21 | launch | be fix branch r2 (resume) | claude:sonnet (orca, ctx_e4bc128006a5) | running. Incident: Orca restarted; ctx_49fa2a15ee26 lost (`stopReason=lost`) with one uncommitted RED test change, kept; /tmp/sso-multi-app was gone, spec rewritten (L094) | /tmp/sso-multi-app/spec-be-fix5-resume.txt |
| 2026-11-21 | be fix | branch r2 F1 | claude:sonnet (orca, ctx_e4bc128006a5) | succeeded @2e78d1ca5: RED → GREEN (15 pass); 515 pass; gate, parity 0. Merged @14e828994; orchestrator reran integration-client → 76 pass | commit 2e78d1ca5 |
| 2026-11-21 | review-CODE branch | r3 | codex:gpt-6-luna high | APPROVED @14e828994, 0 open | docs/reviews/2026-11-20-sso-multi-app-code-branch-r3.md |
| 2026-11-21 | hand-off | T18 | orchestrator | records and CODE branch review closed; next QA (Mikael) | – |
| 2026-11-21 | qa | T19–T20 | claude:claude-opus-5-5 (QA position, user choice) | black box: 40 BB rows PASS (API live on flamboyan_ssomulti_contract, Orca browser screens, named tests for migration and race cases); white box: 14 WB rows PASS (BR6, BR18, BR19, BR21–BR30); findings Q1, Q2 low open; result PENDING (user black box sign-off) | docs/qa/2026-11-20-sso-multi-app.md |
| 2026-11-21 | self-review QA | T21 | claude:claude-opus-5-5 | pass: every AC of the README QA scope has a BB row, every BR has a WB row, every finding has a status, no secret in the evidence | docs/qa/2026-11-20-sso-multi-app.md at a66c4e2cf |
| 2026-11-21 | review-QA final | r1 | codex:gpt-6-luna high | REVISE @a66c4e2cf, 1 medium (ledger self-review rows) | docs/reviews/2026-11-20-sso-multi-app-qa-final-r1.md |
| 2026-11-21 | review-QA final | r2 | codex:gpt-6-luna high | APPROVED @d4b6c649a, 0 open | docs/reviews/2026-11-20-sso-multi-app-qa-final-r2.md |
| 2026-11-21 | lesson | user correction | claude:claude-opus-5-5 | L205: give each worktree its own API port, Vite port, databases, and Redis indexes; follow-up issue #389 (milestone #26) makes the Vite proxy target configurable | docs/lessons/L205-worktree-own-ports.md |
| 2026-11-21 | verify | branch-finish §2 | orchestrator | after merging origin/main @0e903dbb0 (code; later commits docs only): backend-verify bun, prisma, migrate, conventions, arch, typecheck, shared (1599 pass) ✅; test 6481 pass, 2 fail in `integration/forecast-group.service.test.ts` (statement timeout under host load, load avg ~3.2; main's L201) → that file rerun alone 18 pass; parity --strict, web typecheck, check:security PASS ✅; test:migration 275 pass, 3 skip; arch without DATABASE_URL 33 pass; check:bun ✅. frontend-verify: check 0 error (2 warn on main), test:logic 3016, test:ui 2110, build ✅, route tree unchanged, greps no hit (1346 lines). Postman validate ✅ | /tmp/sso-multi-app/backend-verify-final.log |
| 2026-11-21 | close-out | lessons | claude:claude-opus-5-5 | incidents → lessons: DESIGN r1 F1/F2 → L202; DESIGN r2 F1 → no lesson (miss of L178, recorded); PLAN r1 F1–F3 → no lesson (F2 miss of L120; F1 noted for the fold); be security F1 (preview snapshot) → no lesson (L168 covers serialised reads); be CODE r1/r2 → L203; O7 baseline test → L204; T9 no worker_done → no lesson (transports.md §3 already says a model can skip worker_done; first sonnet case recorded here); Orca restart, lost worker and /tmp → no lesson (L094); branch r1 slice 1 F1 and r2 F1 → L206; branch r1 slice 3 F1 (copyFrom) → no lesson (one missed path, fixed with a failing test); QA script table name → no lesson (one-step slip); QA final r1 F1 (self-review FE row) → no lesson (the plan template names the row; added); user correction on worktree ports → L205 (issue #389). `lessons.ts check` ok | docs/lessons/ |
| 2026-11-21 | end stop | – | user | black box sign-off: ya; Q1 and Q2: fix now; push + draft PR after the fixes | – |
| 2026-11-21 | launch | be fix QA Q1 | claude:sonnet (orca, ctx_0c859607654a) | running | /tmp/sso-multi-app/spec-be-q1.txt |
| 2026-11-21 | launch | fe fix QA Q2 | claude:sonnet (orca, ctx_11939e58629c) | running | /tmp/sso-multi-app/spec-fe-q2.txt |
| 2026-11-21 | be fix | QA Q1 | claude:sonnet (orca, ctx_0c859607654a) | succeeded @c283719a3: RED → GREEN; API gate 0; integration-client 76 pass; parity 0 | commit c283719a3 |
| 2026-11-21 | fe fix | QA Q2 | claude:sonnet (orca, ctx_11939e58629c) | succeeded @0ddd1681f: RED → GREEN; web gate 0 (3016); test:ui integration-client 54; greps no hit | commit 0ddd1681f |
| 2026-11-21 | merge + checks | QA Q1, Q2 | orchestrator | merged @64780204f; integration-client.sso 17 pass; sso-settings-dialog 11 pass; API gate 0 error; web check 0 error; greps no hit (1365 lines) | – |
| 2026-11-21 | review-CODE | Q1/Q2 delta | codex:gpt-6-luna high | APPROVED @64780204f, 0 open | docs/reviews/2026-11-20-sso-multi-app-code-q1q2.md |
| 2026-11-21 | qa | retest Q1, Q2 | claude:claude-opus-5-5 | BB41 PASS (live API 422 with the ui.md text); BB42 PASS by unit test, browser blocked by the PO-Tracking worktree on [::1]:3000 and :3001 (L205 evidence added); QA Result PASS, user black box sign-off 2026-11-21 | docs/qa/2026-11-20-sso-multi-app.md |
| 2026-11-21 | finish | O8 | orchestrator | pushed feature/sso-multi-app at b6d6a98ff; draft PR #390 (Closes #382–#386, milestone #25); readiness Ready for PR; CI not run on a draft (billing block since 2026-11-11) | https://github.com/mandalikaitdeveloper/erp-mwsh/pull/390 |
