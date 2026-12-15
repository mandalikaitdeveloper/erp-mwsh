# Backend security review — item S4-2a main Warehouse (be track)

Scope: apps/api/src/modules/application/warehouse (route, controller, service), apps/api/src/lib/warehouse-destination.ts, apps/api/src/modules/application/qc/internal/destination-warehouse.shared.ts (diff `73be20515..a2db4cac2`)
Skill: backend-security-review
Findings: none
Remediation: none needed
Re-review: added-line grep for `$queryRawUnsafe`, `$executeRawUnsafe`, `Prisma.raw(`, `c.req.json(`, `z.coerce`, `as any`, `console.`: no hit; route `POST /api/app/warehouse/:slug/main` has `requirePerm("warehouse:read")`, `requirePerm("warehouse:update")`, `forbidActAs`, `validate("param")`, `validate("json", RequestWarehouseMainSchema)` (strict), then the handler; the handler logs one UPDATE row per holder; typecheck 0; tests of warehouse, lib, purchase, qc, forecast, inventory, integration, migration: 9103 pass, 0 fail; `bun run check:security` on the committed head (plan ledger row `self-review BE`)
Status: PASS

## Checklist

| Area | Result |
|---|---|
| Authorization (S01, S05) | The main move needs warehouse:read + warehouse:update with the all scope (it changes the old holder too); a scoped token gets 403 (route test); act-as refused (S14) |
| SQL and N+1 (D04, D09, D10) | Tagged queries only; the holder read is one query (`findMainWarehouse`, plain or `FOR SHARE`); destination options read at most two rows |
| Input (H02, H03) | Strict body `{ main_kind }` from @erp/shared; param schema |
| Data exposure (H04) | `main_kind` added to the mapped response; no new sensitive field |
| Integrity (S10–S14, D12–D14) | The holder is decided by the server; the move locks the rows `FOR UPDATE` in id order with retries; partial unique `warehouses_one_main_per_kind_key` and CHECK `warehouses_main_kind_check` back the service; one QC Warehouse guard with P2002 mapped to 409 `WAREHOUSE_QC_INCOMING_EXISTS`; two held-lock race tests; a repeat move writes nothing |
| Organization scope (S09) | No new boundary |
| Dependencies | No new package |

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST /warehouse/:slug/main | ok: body holds the kind only | ok: repeat = 200, no write; concurrent moves serialised (race tests) | ok 403 without update; act-as refused | ok: scoped token 403; system or unknown slug 404 | n/a | ok: trashed, non-STANDARD, or wrong-type holder refused (422/DB CHECK) | n/a |
| PUT/DELETE /warehouse/:slug on a holder | ok | ok | ok | ok | n/a | ok: 409 WAREHOUSE_MAIN_LOCKED | n/a |
| POST /warehouse (role QC_INCOMING) | ok | ok: P2002 → 409 | ok | ok | n/a | n/a | n/a |
