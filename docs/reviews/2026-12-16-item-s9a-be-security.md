# Backend security review — item S9a Prodev (be track)

Scope: apps/api (paths: apps/api/src/modules/application/prodev/, item/, production/recipe/, forecast/settings/, forecast/internal/, forecast/rm/ readers, purchase/po/candidates/, purchase/po/prodev-source/, purchase/internal/prodev-projection.shared.ts, apps/api/src/lib/recipe-write.ts, apps/api/src/test/arch/) — diff `fb1918047..HEAD` minus the merged be-discontinue files (`forecast/discontinue/`, `forecast/rm/internal/rm-work-order.shared.ts`; their evidence is `2026-12-16-item-s9b-be-discontinue-security.md`). Tasks T7–T15.
Skill: backend-security-review
Findings: 1, 🟡 (fixed in the T16 continuation), added by this track. (1) D14, BR14, BR20: `forecast/settings/settings.service.ts:606-625` (`loadMemberRows`) calls `findOpenProdevMembers` with no item row lock before it. `lib/recipe-write.ts:59-62` and flow.md say the caller holds the item row locks (`FOR UPDATE`) first, so a Prodev write that holds the same row lock commits its membership before the read runs. In `loadMemberRows` the first statement is a plain `tx.item.findMany` (no lock). A Prodev create or update that adds item X to a Projection holds the row of X and has not committed; the Forecast Settings write reads no membership (READ COMMITTED), then moves X to another Forecast Group or changes its role after the Prodev commit. The BR14 guard misses that member. The window is small and the damage is a member whose group or role changed under an `OPEN` Projection, which the finish recomputes, so 🟡 and not 🔴. Callers: `validateMembers` (line 644) and `confirmBootstrap` (line 1086).
Marked points of the orchestrator: (1) not a finding. `lib/recipe-write.ts` imports only `@prisma/client` types, `@erp/shared/...`, and `./errors.js` (no `modules/` import, A08). It holds the shared item and recipe steps and the Prodev membership read, which `item`, `production/recipe`, and `forecast/settings` all need; every function takes `tx` or a `db` slice from the caller (A05). `bun run --cwd apps/api test src/test/arch` 126 pass confirms L1 to L3 and A08. (2) is finding 1. (3) not a finding. `item-status.service.ts` and `item-others.service.ts` lock all ids `ORDER BY id FOR UPDATE`, then call `findOpenProdevMembers` in a new statement on the rows whose value would change, and throw one 409 `Item dikelola Prodev` with the managed SKUs (`details.skus`) before the `updateMany`; nothing is written, so the batch is refused as a whole (BR14, api.md). A row set to its stored value is not a change (test `a bulk status change to the stored status of a member is not a change`). The tests `a bulk status change that holds a member is refused as a whole` and `a bulk Others change that holds a member is refused as a whole` in `item-prodev-guard.test.ts` cover it. The SKUs in `details` belong to items the caller can already read with the item permission.
Remediation: applied in the T16 continuation (see Re-review below). Finding 1: in `loadMemberRows`, run `SELECT id FROM items WHERE id = ANY(${ids}::text[]) AND type = 'FG' AND deleted_at IS NULL ORDER BY id FOR UPDATE` instead of the plain `findMany` (same `items.length !== ids.length` check), so `findOpenProdevMembers` runs after the item row locks, as BR20 orders it (Projection → Forecast Group → items). Check the order of the two callers: the group row lock of the group write must come before this call. Add a held-lock test: a transaction holds the item row `FOR UPDATE` and inserts a member of an `OPEN` Projection; the Forecast Settings write waits, then answers 409 `Item dikelola Prodev`. Disposition left to the orchestrator: accept and fix in a continuation launch, or reject with evidence.
Re-review: read of the whole non-test diff `fb1918047..HEAD` outside the merged be-discontinue files (46 source files; hand-read: `lib/recipe-write.ts`, the guards in `item*.service.ts`, `item-trash.service.ts`, `settings.service.ts`, `recipe.service.ts`, the three import paths, the route and controller diffs of `prodev/`, and `prodev/work-order/work-order.service.ts`; scanned for loops, locks, and raw SQL in `projection`, `options`, `recommendation`, `forecast`). Added-line grep for `$queryRawUnsafe`, `$executeRawUnsafe`, `c.req.json(`, `z.coerce`, `as any`, `console.`, `: any`: no hit; `Prisma.raw(` has one hit, `Prisma.raw("si")` in `rm-open-po.shared.ts`, a code constant alias (allowed by the skill). No `await` inside a row loop in the new `prodev/` services. Every `prodev/` route registers `requirePerm` first (32 registrations, `PERMISSIONS.prodev.manage` and the sign-off keys); the diff changes names only, no new route. The Prodev Work Order save keeps `idempotency_key` (scope, key, `request_hash`) in its transaction. `bun run --cwd apps/api test src/test/purchase/po/candidates src/test/forecast/discontinue src/test/arch` 474 pass, 2 fail before the T15 pin fix (`slices.arch.test.ts` count 28 → 27, fixed in T15, then `src/test/arch` 126 pass, 0 fail; the other failure is the known act-as approver case of be-discontinue, ignored by order); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0, no error. `rg -n "lockFinalizedItemPeriods" apps/api/src`: the function is defined once, in `forecast/rm/internal/rm-work-order.shared.ts:102`. `bun run check:security` runs in the orchestrator (O7).
Re-review (continuation after T16): the orchestrator accepted finding 1 and the S26 nit. Disposition: finding 1 FIXED, the S26 nit FIXED. Finding 1: `loadMemberRows` in `settings.service.ts` now runs `SELECT id FROM items WHERE id = ANY(ids) AND type = 'FG' AND deleted_at IS NULL ORDER BY id FOR UPDATE` before `findOpenProdevMembers`; both callers (`validateMembers`, `confirmBootstrap`) run inside the group-first writer, so the order stays Projection → Forecast Group → items. The held-lock test `a group create waits on a held item lock and then sees the new OPEN membership: 409` in `src/test/forecast/settings/prodev-group.test.ts` ran RED before the fix (the Settings write moved the member after the Prodev commit) and passes after it. S26 nit: `projection.controller.ts` strips control characters from the SKUs and the group name in the create, update, and Trash log lines (`withoutControlChars`, `lib/log-text.ts`); the other `prodev/` controllers log only guid ids, numbers, and a UUID idempotency key. The test `S26: a control character in a new SKU never reaches the create or Trash log line` in `prodev.routes.test.ts` ran RED before the change and passes after it. Track checks: `bun run --cwd apps/api test src/test/prodev src/test/forecast/settings src/test/forecast/sign-off src/test/forecast/rm src/test/item src/test/production src/test/purchase/po src/test/forecast/discontinue src/test/arch` 3888 pass, 0 fail; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck` exit 0; `bun run --cwd apps/api check:conventions` 0 error (4 warn, none from this change); `bun run check:parity` 0 error, 0 warn. `bun run check:security` runs in the orchestrator (O7).
Status: PASS

## Routes reviewed: 32 registrations in `prodev/` (no route added or removed by this diff; handlers renamed from slug to item id)

| Group | Key | Other middleware |
|---|---|---|
| `prodev/projection` (list, detail, create, update, delete, finish) | `prodev.manage` (read keys per route as before) | `validate`, `bodyLimit` 512 KiB, `logActivity` on writes |
| `prodev/options` (reference groups, members, `reference-items/:item_id/recipe`, `component-options`, adoptable groups, FG options) | `prodev.manage` | `validate("param"\|"query")`, paged with a `take` bound |
| `prodev/forecast` (adjust), `prodev/recommendation` (corrections), `prodev/work-order` (upsert), `prodev/sign-off` | unchanged keys | strict bodies; Work Order upsert has `idempotency_key` |
| `item` bulk status, bulk Others, Trash, FG edit, imports | unchanged keys | the BR14 guard added in the services |

## Checklist

| Area | Result |
|---|---|
| Business rules (§0) | BR14 has tests for the item edit, bulk status, bulk Others, both Trash paths, the imports, the recipe save and delete (`item-prodev-guard.test.ts`, `recipe-prodev-guard.test.ts`). Forecast Settings has `prodev-group.test.ts`; the missing piece is the held-lock race of finding 1 |
| Authorization (S01, S05) | Every route keeps its key as first middleware (BSEC001). Actor from `c.get("user")` (S10). Item ids are `z.guid`/item refs validated in the shared schema |
| SQL (D04, D05, D09) | Tagged templates and `Prisma.sql` only; `Prisma.join` for id lists; membership read is one query for all ids (D09); options lists use `GetPagination` with a bound |
| Input (H02, H03, S06) | Strict bodies; `prodevSku` is `ItemSkuSchema` (trim, max length, spreadsheet formula refused); the Projection body limit is 512 KiB |
| Data exposure (H04, E04) | Mapped DTOs; the item detail adds `prodev_projection { id, name }` only; no credential field |
| Integrity (S10–S14, D12–D14) | The server copies every FG attribute of a new member; the client sends `sku` and the reference only. Lock order Projection → Group → items → conversions (BR20). Finding 1 is the one place without the item lock. Work Order save: idempotent, version-guarded, APPROVED rows refused |
| Exports (S18), uploads (S19) | n/a, the diff adds none |
| Logs (S26) | Activity descriptions carry Projection ids, SKUs, counts, and version numbers. The SKUs come from `ItemSkuSchema`; it does not refuse control characters, and the `prodev/` controllers do not call `withoutControlChars` (`lib/log-text.js`). The winston metadata path and the length limit hold, so this is a nit, not a finding: the be-discontinue controllers already strip them, and a follow-up can add the same call to `projection.controller.ts` (`createNote`, `trashedNote`) |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package; `check:audit` n/a |

## Coverage (owasp.md)

- Idempotency: found, ok. The Prodev Work Order save has the key, scope, and `request_hash` in its transaction. Projection create, update, delete, finish, and the corrections follow the module design (version-guarded, no stock or money posting).
- Race conditions: found, 🟡 finding 1 (Forecast Settings member guard without the item lock). The other BR14 guards run after the item row lock; the Projection writes take the BR20 order, with held-lock tests (`projection.lock.test.ts`).
- N+1: not found. Checked `projection.service.ts`, `options.service.ts`, `recommendation.service.ts`, `findOpenProdevMembers` and the import guards: batched reads and writes (`replaceRecipes` is 4 statements); no `await` in a row loop.
- A01 Access control / API1 / API5 / API7: not found. Keys unchanged; no scoped row; no outbound URL. Tenant: n/a (S09).
- A02 Misconfiguration / API8: not found. No config, CORS, or header change.
- A03 Supply chain: n/a, no dependency change.
- A04 Cryptography: n/a, no secret handling in the diff.
- A05 Injection: not found. Tagged SQL; one `Prisma.raw` of a code constant.
- A06 Insecure design / API6: not found. The abuse-case walk below; the guard refuses the whole batch on a managed member.
- A07 Authentication / API2: n/a, the diff changes no auth code; the sign-off routes keep their gates.
- A08 Data integrity: found, 🟡 finding 1 (the same race). Activity log on each mutation; the replay of the Work Order save writes none.
- A09 Logging and alerting: not found for secrets. The control-character nit above (S26).
- A10 Exceptional conditions: not found. `ConflictError`, `NotFoundError`, `BadRequestError`, `ValidationError` only.
- API3 Object properties: not found. Strict bodies; the server computes status, quantities, and actor.
- API4 Resource consumption: not found. `take` bounds, body limit 512 KiB, `MAX_REFERENCE_ROWS + 1` cap on the reference recipe.
- API9 Inventory: not found. No new public or integration route.
- API10 Third-party APIs: n/a, no third-party call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /projections (create) | ok (server copies attributes) | n/a (a second create makes a second Projection; the group name is unique) | ok (403) | n/a | ok (limits in schema) | n/a | n/a |
| PUT/DELETE /projections/:id, finish | ok | ok (version guard, 409) | ok (403) | n/a | n/a | ok (finished Projection refused) | n/a |
| POST work-orders (upsert) | ok (item must be a planned component) | ok (S11) | ok (403) | n/a | ok (> 0 in schema) | ok (APPROVED refused) | n/a |
| PATCH /item/fg bulk status, Others, FG edit, Trash | ok | ok | ok (403) | n/a | n/a | n/a | n/a |
| Forecast Settings member writes | ok | ok | ok (403) | n/a | n/a | n/a | n/a |
| Forecast Settings member race with a Prodev write | 🟡 finding 1 | n/a | n/a | n/a | n/a | n/a | n/a |
