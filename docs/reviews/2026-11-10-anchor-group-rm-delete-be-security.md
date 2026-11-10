# Backend security evidence — anchor group item removal on RM soft delete, track be

Skill: backend-security-review
Scope: apps/api (`git f958e27a..a57bf2bf` on `hotfix/anchor-group-rm-delete`): `apps/api/src/modules/application/inventory/rm/rm.service.ts` (`softDelete`), `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts` (`missingRoleReasons`, `evaluateStoredGroups`), and every route of `inventory/rm` and `forecast/rm/anchor-group`.
Tier: Standard, job `hotfix`. Reviewer of this gate: the building session (claude:fable-5), 2026-11-10.

Routes reviewed: 20
- `inventory/rm` (13): `POST /report/csv`, `POST /report/print`, `GET /export`, `GET /export/print`, `DELETE /clean`, `PATCH /restore/:slug`, `DELETE /force/:slug`, `PATCH /forecast-eligibility`, `GET /`, `POST /`, `PUT /:slug`, `GET /:slug`, `DELETE /:slug`. Each has `requirePerm` first (`rm.route.ts:22-106`).
- `forecast/rm/anchor-group` (7): `GET /`, `GET /lookup/materials`, `GET /:id/preview`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`. Each has `requirePerm` or `requireAnyPerm` first (`anchor-group.route.ts:17-36`).

Business rules to tests (L007): BR18 and AC15 map to `rm.service.test.ts` → "rmService.softDelete with an anchor group (BR18)" (6 tests), `anchor-group.read.test.ts` → 2 "BR18:" tests, `anchor-group.routes.test.ts` → "BR18: a group that lost its %s item…" (2 cases), and `anchor-group.read.shared.test.ts` → "missingRoleReasons (BR18)" (4 tests). No gap.

Findings:
1. **Low** (S02, S14) — `apps/api/src/modules/application/inventory/rm/rm.controller.ts:66`. The activity log of the soft delete says only `Soft-delete RM #<slug>`. The delete now also removes an anchor group item (group, role, yield). No record keeps that item, and an RM restore does not bring it back. A planner cannot see who emptied a group, or which yield to enter again. [Certain]
   - Disposition (user, 2026-11-10): accepted. Fixed in `a91eefe9`: `softDelete` returns `removed_anchor_group_item`; the controller adds the group name, the role, and the yield to the activity description and still answers `{ deleted }` only. Route test "BR18: 200 removes the anchor group item and the activity log names the group, the role, and the yield" failed first.
2. **Low** (T02) — `apps/api/src/test/inventory/rm/rm.routes.test.ts:268`. `DELETE /api/app/inventory/rm/:slug` has no 401 test and no 403 test. The gate exists in code (`rm.route.ts:105-106`, `inventory:rm:delete`). The gap is older than this change. It matters more now: the route also changes forecast configuration. [Certain]
   - Disposition (user, 2026-11-10): accepted. Fixed in `a91eefe9`: route test "401 without a token and 403 without inventory:rm:delete; the RM and its anchor group item stay" (`is_system: false`). It passed on its first run: it covers a gate that exists; no mutation run was made on `requirePerm`.
3. **Low** (S01, design decision) — an actor with `inventory:rm:delete` and without `forecast:rm:anchor-groups` now removes an anchor group item. Before this change the same actor already made the whole group inactive with the same soft delete, so the reach on planning is not wider; the new part is the permanent loss of the item. This follows the user decision of 2026-11-10 (BR18). [Certain]
   - Disposition (user, 2026-11-10): accepted by design. Recorded as abuse case AB7 in `docs/modules/forecast/anchor-group/README.md` (`a91eefe9`). Finding 1 gives the trace.

Remediation: findings 1 and 2 fixed in `a91eefe9`; finding 3 accepted by design and recorded as AB7 in `a91eefe9`.
Re-review: 2026-11-10 at `a91eefe9`: the diff of `rm.controller.ts` and `rm.service.ts` re-read. The activity description carries the group name (planner text, max 100 characters, truncated at 255 by `logActivity`), the role, and the yield; no secret (S03). The response body is unchanged (`{ deleted: true }`, route test). `bun run --cwd apps/api test src/test/inventory/rm/ src/test/forecast/rm/anchor-group/`: 471 pass, 0 fail. `bun run --cwd apps/api gate`: exit 0.

### Coverage (owasp.md)
- Idempotency: n/a: the soft delete posts no stock, money, or document. A repeat returns 400 "sudah berada pada status deleted" (`rm.service.ts`, checked under the row lock; test "throws 400 if already deleted").
- Race conditions: not found: `softDelete` is a locked check-then-act in one transaction (`SELECT … FOR UPDATE`, D14). The group save holds the same RM row `FOR SHARE` (`anchor-group.service.ts:223`). Race test "race: a group save that adds the RM commits while the soft delete waits…" fails when the lock and the order are removed (mutation run 2026-11-10). Lock order checked against group `update` (group row → RM `FOR SHARE` → items), group `remove` (group row → items), and RM `update` (advisory lock → RM row): no cycle, because `softDelete` holds only the RM row when it waits for an item row, and no group writer holds an item row while it waits for an RM row.
- N+1: not found: `softDelete` runs four statements, none in a loop. `missingRoleReasons` reads the items already loaded by the batched group query (`evaluateStoredGroups`); no query was added.
- A01 Access control / API1 / API5 / API7: found: findings 2 and 3. All 20 routes are gated in code.
- A02 Misconfiguration / API8: not found: no config, CORS, header, or env change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no secret, token, or hash in the diff.
- A05 Injection: not found: the one raw query is a tagged template with `slug` bound (`rm.service.ts`, D04); `slug` comes from `validate("param", …)`.
- A06 Insecure design / API6: found: finding 3 (accepted design, user decision).
- A07 Authentication / API2: not found: no auth path changed.
- A08 Data integrity: not found: `deleted_at` and the item delete commit together (D03); a failed soft delete removes no item (test "a failed soft delete (already deleted) removes no item"). `RmAnchorGroupItem.rm_id` keeps `onDelete: Restrict`.
- A09 Logging and alerting: found: finding 1.
- A10 Exceptional conditions: not found: 404 and 400 are `AppError` subclasses thrown inside the transaction, so it rolls back; the preview of a group without an anchor now returns 409, not a 500 from a non-null assertion (route test "BR18: a group that lost its ANCHOR item…").
- API3 Object properties: not found: no response field added; `invalid_reasons` carries two fixed Indonesian texts, no user data.
- API4 Resource consumption: not found: one row lock per request; the wait is bounded by the Prisma interactive transaction timeout and the 60 s Hono timeout. No new unbounded query.
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: not found: the sheet sync is enqueued after the commit, outside the transaction (C04), as before.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| DELETE /api/app/inventory/rm/:slug | ok: no body; actor from the token (S10) | ok: second call 400, one effect (D14) | gated in code; no 401/403 test (finding 2); cross-key effect (finding 3) | n/a: RM have no owner scope (S09) | n/a | n/a: an anchor group item is configuration, not a posted record (D11) | n/a |

Status: PASS
