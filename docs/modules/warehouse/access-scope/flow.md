# Warehouse access scope — Flows

The feature adds no status and no job. It adds one scope decision and two cross-module rules
between `warehouse` and `rbac`.

## Scope decision

```mermaid
flowchart TD
  req["Request with a warehouse slug or a list"] --> sys{"System position?"}
  sys -->|yes| all["Scope: all Warehouses"]
  sys -->|no| full{"Holds warehouse:read?"}
  full -->|yes| all
  full -->|no| keys{"Holds one warehouse:read:slug key?"}
  keys -->|no| deny["403 at the route guard"]
  keys -->|yes| some["Scope: the slugs of its keys"]
  all --> svc["Service query"]
  some --> svc
  svc --> inscope{"Warehouse in scope?"}
  inscope -->|yes| ok["Read or write"]
  inscope -->|no| nf["404 NOT_FOUND"]
```

| Step | Where | Rule | Status |
|---|---|---|---|
| Guard: the actor holds `warehouse:read` or one Warehouse key | `requirePerm` with a scoped-key option (`apps/api/src/middleware/permission.ts`) | BR5, S01 | implemented |
| Scope: all, or the slugs parsed from the actor's keys | controller, from `c.get("user")`, passed to the service | BR1, BR3, BR13 | implemented |
| Filter: the list and every by-slug query add the scope to the `where` | `warehouse.service.ts`, `warehouse/stock/stock.service.ts` | BR3, BR4, BR6, BR8 | implemented |

The permission keys of the actor come from the access token, as for every other key
(`apps/api/src/middleware/auth.ts:105`). A change of a Role's keys reaches an account at its
next token refresh, at most `ACCESS_TOKEN_TTL_SEC` (900 s) later. An act-as session reads the
keys from the database on every request (`auth.ts:36-52`).

## Main flow: give a Warehouse to a Role

```mermaid
sequenceDiagram
    actor A as RBAC admin
    participant W as apps/web
    participant R as rbac (api)
    participant D as Postgres
    A->>W: open the Role permission editor
    W->>R: GET /api/app/rbac/permissions
    R->>D: read the active Warehouses
    R-->>W: static keys and one warehouse:read:slug item per Warehouse
    A->>W: select "Lihat gudang Pusat SBY", Simpan
    W->>R: PUT /api/app/rbac/roles/:id/permissions
    R->>D: one transaction, check each Warehouse key against an active Warehouse (BR10)
    R->>D: check the delegation rule, write the Role, activity log
    R-->>W: 200
```

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Role save checks Warehouse keys | none (direct query on `warehouses` in `rbac/role/role.service.ts`) | `PUT /rbac/roles/:id/permissions` with a Warehouse key | The Warehouse rows are locked in the save transaction, so a parallel delete waits | none | implemented |
| Permission catalog lists Warehouses | none (direct query in the `rbac/permission` feature) | `GET /rbac/permissions` | none, read only | none | implemented |
| Warehouse delete checks Role keys | none (direct query on `roles` in `warehouse.service.ts`) | `DELETE /warehouse/:slug` | The Warehouse row lock that `softDelete` takes, read of `roles` after the lock (BR11) | none | implemented |

No service imports another feature's service (A02). Each side reads the other table with its
own query, and the shared key helpers live in `@erp/shared`.

## Delegation of Warehouse keys

Rule: README BR15 (AC25–AC28). `warehouse:read` already grants every Warehouse (BR1), so its
holder may give any Warehouse key. The delegation helper
(`apps/api/src/lib/rbac/role-assignment.ts:110-125`) checks exact keys today; it learns this one
case from the shared scoped-key helpers. Every other key keeps the exact-match rule.
