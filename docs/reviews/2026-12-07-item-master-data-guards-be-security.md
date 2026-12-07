# Backend security evidence — unit name rule (T6, track be)

Skill: backend-security-review
Scope: apps/api, diff `git diff e5005de1c..HEAD` (T6): `apps/api/src/modules/application/master/unit/unit.service.ts`, `apps/api/src/test/master/unit/unit.service.test.ts`, `apps/api/src/test/master/unit/unit.routes.test.ts`. The routes and the controller of the unit module are unchanged and were read for the guards.
Section result: T6 reviewed, no finding that needs a code change.
Findings:
1. Info — `unit.service.ts` `create`, `update` (API3, S05): the 409 `UNIT_NAME_TAKEN` tells a caller that a unit name exists. The unit list is a global lookup read (S01, BSEC001 allowlist) that already returns every unit name and slug, so the 409 adds no new disclosure.
   Disposition: rejected, no change. The data is already readable by every active account.
2. Info — `unit.service.ts` (D13, D14): the pre-check `assertSlugFree` is a check-then-act pair. A parallel create passes the pre-check and loses at the `units.slug` unique index (P2002). The catch maps P2002 after the `$transaction` to the same 409.
   Disposition: accepted, covered. Test: `unit.service.test.ts` → "AC6: one of two parallel creates wins, the other gets 409" (`Promise.allSettled`, one fulfilled, one 409, one row).
3. Info — `unit.service.ts` `update` (E01, A04): `isPrismaUniqueError` matches any P2002 and `Unit` has one unique index besides the id (`slug`), so every P2002 means a taken slug. A new unique index on `units` would need a narrower check (`isPrismaUniqueErrorOn`).
   Disposition: accepted, no change now. Verified in `schema.prisma` (`model Unit`): only `slug` is unique.
4. Info — `unit.service.ts` `update` (BR6): a rename keeps the stored slug when `normalizeSlug(name)` equals `normalizeSlug(existing.name)`. A legacy `kg-2` row can then keep a slug that is not the plain slug of its name. It cannot take a slug of another row, because the slug is not written again.
   Disposition: accepted by design (BR6, AC8). Test: "AC8: a unit with a legacy suffix slug stays editable".
5. Info — routes (S01, S05, S10): `unit.route.ts` is unchanged. `POST`, `PUT`, `DELETE` keep `requirePerm(unitCreate|unitUpdate|unitDelete)`; `GET /:id` keeps `unitRead`; the `GET /` list is the allowlisted global lookup. The controller writes `logActivity` on every write and takes the actor from `c.get("user")`. The new 409 goes through `AppError`, so `errorHandler` returns no stack and no SQL text.
   Disposition: accepted, no change.
Remediation: none needed. No finding needs a code change.
Re-review: done on `78b6da6d2` plus this evidence commit. `bun run --cwd apps/api test src/test/master/unit/`: exit 0 (31 tests). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0. `bun run check:parity`: exit 0, 0 error, 0 warn. The `check:security` scan runs at the orchestrator step O7 after the commit.

### Coverage (owasp.md)

- Idempotency: not found. The diff adds no stock, money, or document POST. A repeated unit create gives 409 and no second row (unique index on `units.slug`).
- Race conditions: found, Info (finding 2). The pre-check is check-then-act; the `units.slug` unique index backs it and P2002 maps to the same 409. Test: AC6 with `Promise.allSettled`.
- N+1: not found. Hand review (T09): `create` and `update` run at most one extra `findFirst`; no query in a loop.
- A01 Access control / API1 / API5 / API7: not found. `unit.route.ts` is unchanged: `requirePerm` on POST, PUT, DELETE, and `GET /:id`; `GET /` is the S01 global lookup read. No role is read from the request. No user-supplied URL is fetched. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a. The diff changes no body limit, CORS, header, or documentation route.
- A03 Supply chain: n/a. The diff adds or changes no dependency; `package.json` and the lockfile are unchanged.
- A04 Cryptography: n/a. The diff touches no secret, token, password, or cookie.
- A05 Injection: not found. Prisma query builder only (`findFirst`, `create`, `update`); no raw SQL; sort keys stay in `UNIT_SORT_KEYS`. The 409 message and `details` are fixed strings with no user text.
- A06 Insecure design / API6: not found. The slug is computed on the server from the name; the client never sends it. The invariant (unique name by slug) is backed by a database constraint. Abuse case AB5 (look-alike unit) is refused with 409 and no new row. The diff adds no scriptable business flow.
- A07 Authentication / API2: n/a. The diff changes no login, refresh, token, or credential path.
- A08 Data integrity: not found. The controller still writes `logActivity` on every unit write; the diff changes no controller. No posted record or history table is involved. No job after a commit (J02).
- A09 Logging and alerting: not found. The diff adds no log call and no secret to a log. Activity log unchanged. Alerting on 5xx and auth failures has no rule; nothing changed.
- A10 Exceptional conditions: not found. The new conflict is `ConflictError` (`AppError` subclass) rendered by `errorHandler`; P2002 is caught and mapped after the `$transaction`; any other error is rethrown; no stack or SQL text reaches the client.
- API3 Object properties: not found. The body goes through `validate`; the response DTO is `{ id, slug, name }` as before; the client sets no slug.
- API4 Resource consumption: not found. No new list, array, or loop; the added `findFirst` reads one row by an indexed unique column. The name is capped by the existing schema.
- API9 Inventory: not found. The diff adds no route. The 409 `UNIT_NAME_TAKEN` change is already in the planned module docs; no public or integration route is touched.
- API10 Third-party APIs: n/a. The diff adds no outbound call.

Status: PASS
