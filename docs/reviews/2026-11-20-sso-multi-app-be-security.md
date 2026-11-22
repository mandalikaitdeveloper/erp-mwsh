# Security evidence — SSO per-app permission catalog, be track (T4–T8)

Skill: backend-security-review (Full tier, be track, worker checkpoint; the orchestrator runs `check:security`)
Scope: apps/api (`modules/application/integration-client/sso-catalog/`, `integration-client.service.ts` `updateSso`, `modules/oidc/token/token.service.ts`, `modules/application/rbac/permission/`, `modules/application/rbac/role/role.service.ts`; tests under `src/test/integration-client`, `oidc`, `me/sso`, `rbac`)
Findings: no 🔴 finding. Five 🟡 findings (F1–F5 below), each with a disposition (orchestrator, 2026-11-20).
Remediation: F4 fixed in `ebdef4b02` (hard take caps). F1 fixed in `7de70f613` (preview reads on one RepeatableRead snapshot). F2 rejected, F3 moved to T9, F5 accepted with no change.
Re-review: F1 and F4 tests failed first, then passed. `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration-client src/test/oidc src/test/me/sso src/test/rbac` → exit 0, 511 pass, 0 fail. `bun run --cwd apps/api gate` → exit 0. `bun run check:parity` → exit 0.
Status: PASS

## Routes reviewed: 5

- `GET /api/app/integration-clients/:code/sso/catalog` — `requirePerm(system:integration:read)`
- `POST /api/app/integration-clients/:code/sso/catalog/preview` — `requirePerm(system:integration:manage)`, body limit 512 KiB
- `PUT /api/app/integration-clients/:code/sso/catalog` — `requirePerm(system:integration:manage)`, body limit 512 KiB
- `GET /api/app/rbac/permissions` — `requireAnyPerm(RBAC_READ_KEYS)` (existing; response extended)
- `PUT /api/app/rbac/roles/:id/permissions` — `requirePerm(system:role:manage)` (existing; validation extended)
- Also changed: `PUT /:code/sso` (BR23), `POST /api/oidc/token` (claim source).

## 🟡 Should fix

1. **F1 — `sso-catalog.service.ts:previewSsoCatalog` — the preview reads the version and the rows in separate statements, with no lock (D12).**
   Risk: a parallel apply can land between the two reads, so the diff mixes two states. The apply still compares `catalog_version` under the lock and answers 409, so no write is wrong.
   Proposed fix: none needed for safety. To make the preview exact, read both in one `$transaction` at `RepeatableRead`. Accept as is.
   **Disposition: accepted, fixed.** `previewSsoCatalog` reads the version, the rows, and the held keys in one `$transaction` at `RepeatableRead`. Test: a held `ACCESS EXCLUSIVE` lock on the catalog table delays the rows read while the version and a key commit; the old code returned version 0 with the new rows (RED), the new code returns a matching pair (GREEN).
2. **F2 — `role.service.ts:endSatelliteSessionsOfRole` — the end-session jobs are queued after the commit, best effort (J02 gap, BR14).**
   Risk: when the post-commit read or the enqueue fails, the sessions of a removed key stay until they end by themselves. Same design as before this change; the new prefix query adds one more read to that path.
   Proposed fix: out of scope for this track; it needs the transactional outbox (J02). Keep the logged error.
   **Disposition: rejected.** The post-commit enqueue is the existing BR14 design; the outbox (J02) is out of scope.
3. **F3 — `catalog.schema.ts` (shared): `description` and `group` accept control characters and markup (S26, A05).**
   Risk: a manifest uploaded by an actor with `system:integration:manage` puts text into the Hak Akses editor. React escapes it, so no XSS today; a future raw render or a log line could expose it.
   Proposed fix: ARC (contract owner) strips control characters in the shared schema with a `transform`, in T9. The be track may not edit `packages/`.
   **Disposition: accepted, moved to T9** (the contract owner ARC edits `packages/shared`). No change in the be track.
4. **F4 — `permission.service.ts:listPermissionItems` — the list is not paginated and grows with clients × keys (S22, API4).**
   Risk: bounded by 200 active keys plus held retired keys per client, one query for all clients (D09). A large number of clients makes a large response.
   Proposed fix: none now. Add a client cap or a per-app fetch when a deployment has more than about 20 SSO apps.
   **Disposition: accepted, fixed by the hard take caps (CODE review be r1 F1).** `listPermissionItems` takes at most 100 clients (order by code) and 20000 catalog rows (order by client, key); a reached cap writes one `logger.warn` line without keys. Test: `permission.route.test.ts` (caps lowered through the `caps` seam) failed first (2 fail), then 10 pass. Commit `ebdef4b02`.
   Stored catalog cap (Q36, BR25, CODE review branch r1 slice 2 F1): one client stores at most 1000 rows. `sso-catalog.service.ts` reads with `take` 1001 in key order, refuses a stored catalog above the cap with 422, and the preview and the apply refuse a result above the cap with 422 that lists at most 50 held retired keys. Test: `sso-catalog.service.test.ts` AC56 failed first (3 fail), then passed.
5. **F5 — `sso-catalog.controller.ts:previewHandler` reuses the name in `R002_EXEMPT` (`scripts/conventions/r002-log-activity.ts`).**
   Risk: the exemption is by handler name, not by route. The handler really writes nothing, so R002 stays honest today, but a later `previewHandler` that does write would be exempt too.
   Proposed fix: ARC adds a reason line for the catalog preview next to the existing `previewHandler` entry. The be track may not edit `scripts/`.
   **Disposition: accepted as low risk, no change** (the catalog preview writes nothing, like the import preview).

## Abuse cases AB11–AB17

| Case | Result | Test |
|---|---|---|
| AB11 cross-app key | Whole file refused with 422; the details name the key; the catalog is unchanged | `sso-catalog.service.test.ts` AC39; `sso-catalog.route.test.ts` 422 |
| AB12 ERP key shadowing | A key outside `<code>:` is refused. A reserved code (`purchase`, `sso`) gets no access key, so its catalog routes answer 404 (A-1) | `integration-client.sso.test.ts` AC37; `sso-catalog.service.test.ts` AC39 |
| AB13 wrong or empty file | Missing keys are retired when held, removed when unheld; no `roles` row changes; a corrected file revives; one activity row names the uploader | `sso-catalog.service.test.ts` AC43, AC44; `sso-catalog.route.test.ts` activity row |
| AB14 self-grant through a new key | A new key belongs to no Jabatan. A direct Jabatan save by an actor without the key is 403 (delegation reads the database) | `sso-catalog.service.test.ts` AC43 (roles unchanged); `role.route.test.ts` direct PUT 403; `token.test.ts` AC46 |
| AB15 revive a retired grant | A listed retired key returns to the claim; the activity row counts it | `sso-catalog.service.test.ts` AC44; `token.test.ts` AC44 |
| AB16 oversized file | `bodyLimit` 512 KiB runs before `validate` (413); 201 keys → 422 | `sso-catalog.route.test.ts` 413; `sso-catalog.service.test.ts` AC42 |
| AB17 upload race | Two applies at one version: one 409, the catalog equals one whole file; the apply waits for a held `RBAC_GRANT` | `sso-catalog.race.test.ts` AC48, AC54 |

## Abuse-case walk (mutating endpoints)

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PUT /:code/sso/catalog | ok (version, counts, actor all server side; S10) | ok (equal file → `unchanged`, no write, no log row; stale version → 409) | ok (401, 403 read-only and none) | ok (unknown client and client without key → 404) | ok (200 keys max, 20 deps, lengths capped) | n/a (no posted record) | ok (JSON only, 512 KiB cap, no file stored; formula text is not exported) |
| POST /:code/sso/catalog/preview | ok | ok (no write) | ok (401, 403) | ok (404) | ok | n/a | ok |
| PUT /rbac/roles/:id/permissions | ok (keys validated against static registry, access keys, catalog; actor from the token and re-read from the database) | ok (same list → no change) | ok (existing 403 tests, new catalog-key delegation test) | n/a (no owner scope) | ok (64 KiB body cap kept) | n/a | n/a |
| PUT /:code/sso | ok (the access key is ignored in the body; the server sets it once) | ok (guarded `updateMany` on null) | ok (existing 401/403) | ok (404) | n/a | n/a | n/a |

## ✅ Checked, no issue

- Authorization: all 3 new routes gated by `requirePerm` first (BSEC001); 401, 403, and 404 tests exist; the 403 tokens have `is_system: false`; the actor comes from `c.get("user")`.
- SQL: raw SQL only as tagged templates (`unnest(...)`, `jsonb_to_recordset(...)`, `FOR UPDATE`); no `Unsafe`; R010 satisfied (`NOW() AT TIME ZONE 'UTC'`).
- N+1 (D09): one query for the held keys (`permissions && absent`), one `createMany`, one `updateMany`, one `deleteMany`, one raw `UPDATE` for revived and changed keys; role save uses two queries for all keys; the claim uses one indexed read.
- Locks (D14): apply takes `RBAC_GRANT`, then the client row `FOR UPDATE`, as the Jabatan save takes `RBAC_GRANT` first; the only write path to `roles.permissions` is `updateRolePermissions` (grep of `role.update`, `role.create`).
- Integrity: version check under the lock (409); an equal file writes nothing; the held-lock race test proves a key added by a Jabatan save is retired, never removed.
- Data exposure: the catalog and permission responses carry key, text, level, and dependencies only; no secret or hash.
- No new dependency; no env variable; no outbound call; no job payload; no new public route.

### Coverage (owasp.md)
- Idempotency: n/a: no stock, money, or document POST. The apply is idempotent by its version check and the equal-file no-op.
- Race conditions: not found: checked the held-lock race (AC54), the parallel apply (AC48), and the single write path to `roles.permissions`.
- N+1: not found: hand review of every service function listed above; no `await` in a loop over rows.
- A01 Access control / API1 / API5 / API7: not found: `requirePerm` on every new route; unknown client → 404; no outbound URL. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: body limit on the catalog routes; no CORS or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no secret, token format, or key change.
- A05 Injection: found, F3 (control characters in `description` and `group`, no live sink today); SQL checked.
- A06 Insecure design / API6: not found: abuse-case walk above; AB11–AB17 each map to a test.
- A07 Authentication / API2: n/a: no login, refresh, or credential change; the token endpoint only changes the claim source.
- A08 Data integrity: found, F2 (post-commit end-session jobs, existing J02 gap); activity row on every changing apply.
- A09 Logging and alerting: not found: one activity row per changing apply with counts; no secret in the description; the code is validated by `ClientCodeSchema`.
- A10 Exceptional conditions: not found: `ValidationError`, `ConflictError`, `NotFoundError`, `PayloadTooLargeError` only; no raw error text.
- API3 Object properties: not found: shared `.strict()` response schemas; the request has no owner, status, or version-increment field.
- API4 Resource consumption: found, F4 (unpaginated permission list, bounded); 200 keys, 20 dependencies, 512 KiB.
- API9 Inventory: n/a: new routes are under `/api/app/*`, not the integration API. The Postman collection is T17.
- API10 Third-party APIs: n/a: no third-party call.

## Verification run in this session

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → exit 0 (0 conventions errors, 31 arch tests pass, `tsc` clean).
- `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration-client src/test/oidc src/test/me/sso src/test/rbac` → exit 0, 507 pass, 0 fail (31 files).
- `bun run check:parity` → 0 error, 0 warn. `bun run --cwd apps/api build` and `bun run --cwd apps/web typecheck` → exit 0.
