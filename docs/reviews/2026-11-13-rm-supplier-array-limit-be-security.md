# rm-supplier-array-limit — backend security review

Scope: apps/api (`inventory/rm`, `inventory/fg/builder`, `inventory/shared`) and `packages/shared/src/inventory` at 0a303239 (`git diff 4d2e6330..0a303239`)
Skill: backend-security-review
Reviewer: claude:claude-fable-5-2 (the building session; the CODE review by another model family follows)
Findings: F1 (low, S03): the BR5 message shows the stored link count to an actor who cannot read every link. F2 (low, S22, exists before): four request strings have no `.max()`. O1 (exists before, outside this change, not verified by a test): an RM save by an actor with `supplier:fragrance:read` and without `supplier:read` deletes the general links that the actor cannot read.
Remediation: none needed. F1 risk accepted by the user (2026-11-13). F2 and O1 left as they are by the user (2026-11-13); no follow-up issue.
Re-review: n/a (no code changed after the review)
Status: PASS

## Security Review — RM supplier limit per request

Routes reviewed: 14. `rm.route.ts`: 13 registrations, each with `requirePerm` as its first
middleware (3 sub-routers `/import`, `/sheet`, `/stock` not changed). `fg/builder/builder.route.ts`:
1 registration with `requirePerm(PERMISSIONS.inventory.fgWrite)`. Changed registrations: 3
(`POST /inventory/rm`, `PUT /inventory/rm/:slug`, `POST /inventory/fg/builder`).

Business rules and tests (checklist 0): BR1 `rm.schema.test.ts` AC1 + `rm.routes.test.ts` AC1;
BR2 `builder.schema.test.ts` AC2 + `builder.routes.test.ts` AC2; BR3 `builder.schema.test.ts`
AC3; BR4 `rm.schema.test.ts` AC4 + `rm.routes.test.ts` AC4; BR5 `rm.service.test.ts` AC5–AC7 +
`supplier-limit.races.test.ts` + `rm.routes.test.ts` AC5, AC6; BR7 route tests AC10 on the
three routes. BR6 is frontend (T4, T5), not built yet.

### 🔴 Must fix

None.

### 🟡 Should fix

1. **`apps/api/src/modules/application/inventory/shared/rm-write.shared.ts` (`assertSupplierLinkLimit`) — the limit message shows the stored link count (S03)**
   Risk: an actor with `inventory:rm:write` and `supplier:fragrance:read`, without `supplier:read`,
   does not see the general links of an RM (`rm.service.ts:43`, `:63`). When the RM has more than
   5 links and the actor sends more rows than that, the message "Maksimal <n> supplier untuk
   bahan baku ini" shows `<n>`, the count of all links. The exposed value is one number per RM.
   An actor without `supplier:fragrance:read` cannot reach it: `assertFragranceMaterialWrite`
   answers 403 first when the RM has a fragrance link.
   Fix (option): a message without the count ("Jumlah supplier melebihi batas bahan baku ini").
   This changes `api.md` and the frontend text of ui.md for that case.
2. **`packages/shared/src/inventory/rm/rm.schema.ts:20`, `:26`, `:56`, `:57` — `addresses`, `supplier_slug`, `unit`, `raw_mat_category` have no `.max()` (S22; exists before this change)**
   Risk: low after this change: the 512 KB body limit bounds each of them. Fix (follow-up): a
   `.max()` per string in a change of its own; it is a contract change outside the approved design.

### Observation outside this change (exists before; not verified by a test)

O1. [Likely] `rmService.update` checks only fragrance access (`rm.service.ts:44-49` returns at
once when the actor has `supplier:fragrance:read`). `syncSuppliers` deletes every link that the
request does not contain (`rm-write.shared.ts` `deleteMany`). An actor with fragrance read and
without `supplier:read` gets a form without the general links, so a save removes them. This
change does not touch that path. It needs its own bug check (`bug-fix`).

### Coverage (owasp.md)

- Idempotency: n/a: the three routes write master data, not stock, money, or a document; no `idempotency_key` exists on them and none is added (S11 does not apply).
- Race conditions: not found: BR5 is a check-then-act inside the update transaction under the RM row lock (`rm.service.ts`, after `lockPairForRm`); every writer that inserts or deletes a link takes that lock (`rm-write.shared.ts` `syncSuppliers`, `bulk.upsert.ts:53`, `:142`). Held-lock tests in both orders: update vs update, update vs RM import (`supplier-limit.races.test.ts`, 4 tests).
- N+1: not found: `assertSupplierLinkLimit` runs at most one `count`, and none when the request has 5 suppliers or fewer. The inline supplier loop of `resolveSuppliers` exists before; this change bounds it to 5 rows on create, 50 on update, and 100 per FG builder request.
- A01 Access control / API1 / API5 / API7: not found: no `requirePerm` changed; `rmWriteBodyLimit` sits after `requirePerm`, so an unauthorized caller still gets 401 or 403 before the body is read; the existing 401/403 route tests of RM and FG builder pass (75 pass).
- A02 Misconfiguration / API8: n/a: no config, CORS, header, or env change.
- A03 Supply chain: n/a: no dependency change (`hono/body-limit` is part of the installed Hono).
- A04 Cryptography: n/a: no token, password, or key handling.
- A05 Injection: not found: no new raw SQL; the new query is `tx.supplierMaterial.count` with a bound id.
- A06 Insecure design / API6: not found: the stored link count comes from the database inside the transaction, never from the client (S10); a refused request rolls back its inline suppliers (test "an inline supplier of a refused request is not created").
- A07 Authentication / API2: n/a: no authentication path changed.
- A08 Data integrity: not found: a refused update writes nothing (route tests AC4, AC5: name and links unchanged; service tests AC5–AC7). No database constraint on the link count: a user decision (README Scope: the RM import may exceed 5).
- A09 Logging and alerting: not found: activity logs unchanged; the new errors carry a fixed text and a number, no user value.
- A10 Exceptional conditions: not found: the new paths answer 413 `PAYLOAD_TOO_LARGE` and 422 `VALIDATION_ERROR` through `AppError` subclasses; no new 500 path. The FG builder transaction timeout stays 15 s, below the 60 s request timeout.
- API3 Object properties: found F1 (low). No response schema changed.
- API4 Resource consumption: found F2 (low, exists before). The arrays of issue #263 now have `.max()`, the FG builder has a total, and the three routes have a 512 KB `bodyLimit` before the JSON parse.
- API9 Inventory: n/a: no route added or removed.
- API10 Third-party APIs: n/a: no outbound call.

### ✅ Checked, no issue

- Authorization: 14 routes gated; the 3 changed routes keep their keys; 401 and 403 tests exist and pass.
- SQL and N+1: no `Unsafe` call; one bounded `count`.
- Input: the three bodies go through `validate("json", …)`; the update route uses `RequestRMUpdateSchema` from `@erp/shared` instead of an inline `.partial()`; no `z.coerce`.
- Body limit: `bodyLimit` runs before `validate("json")`; the global `sanitizer` does not read the body. Tests send 600 KB and get 413 with nothing written.
- Fraud and integrity: S10 (count from the database), D14 (count under the RM row lock, existing lock order kept), T07 (held-lock races), T11 (AB1–AB6 each have a test; AB3 at the schema).
- `bun run check:security`: see the ledger row.

### Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /inventory/rm | ok: no client limit field; 6 rows → 422 (S10) | ok: a repeat fails on the unique name or code, as before; master data (S11 n/a) | ok: 403 without `inventory:rm:write` | n/a: no owner scope | ok: 6 rows → 422, 600 KB → 413, nothing written | n/a | n/a |
| PUT /inventory/rm/:slug | ok: the limit uses the stored count, not a client value (S10) | ok: parallel updates are serialized; each result is inside the limit (T07) | ok: 403 without the key; 403 on a fragrance RM without fragrance read | n/a: no owner scope; F1 for a masked link count | ok: 51 rows → 422, more than `max(5, stored)` → 422, 600 KB → 413, nothing written | n/a | n/a |
| POST /inventory/fg/builder | ok: 6 rows per array → 422; total above 100 → 422 (schema) | ok: a repeat fails on the unique FG code, as before | ok: 403 without `inventory:fg:write` and the per-part keys | n/a | ok: 600 KB → 413, nothing written | n/a | n/a |

## Dispositions (user, 2026-11-13)

- F1: risk accepted. The message keeps the count: it tells the user how many suppliers the RM can hold, and the exposed value is one number per RM.
- F2: left as it is. No follow-up issue.
- O1: left as it is. No follow-up issue.
- Go-ahead given for the CODE review of the `be` track.
