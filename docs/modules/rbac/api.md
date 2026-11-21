# RBAC — API changes

| Method | Path | Permission | Change | Status |
|---|---|---|---|---|
| GET | `/divisions` | `requireAnyPerm(RBAC_READ_KEYS)`; `visibility=hidden\|all` needs `system:division:manage` | Query `visibility` (#114) | implemented |
| PUT | `/roles/:id/permissions` | `system:role:manage` | none (#111 is UX only) | implemented |
| PUT | `/roles/:id/permissions` | `system:role:manage` | Accepts scoped keys `warehouse:read:<slug>` of an active Warehouse; delegation as in [`warehouse/access-scope/flow.md`](../warehouse/access-scope/flow.md) | implemented |
| GET | `/permissions` | unchanged | Adds one `warehouse:read:<slug>` item per active Warehouse ([`warehouse/access-scope/api.md`](../warehouse/access-scope/api.md)) | implemented |

Details of the Division list: `apps/api/docs/application/rbac/division/README.md` §3.4.
