# RBAC — API changes

| Method | Path | Permission | Change | Status |
|---|---|---|---|---|
| GET | `/divisions` | `requireAnyPerm(RBAC_READ_KEYS)`; `visibility=hidden\|all` needs `system:division:manage` | Query `visibility` (#114) | implemented |
| PUT | `/roles/:id/permissions` | `system:role:manage` | none (#111 is UX only) | implemented |

Details of the Division list: `apps/api/docs/application/rbac/division/README.md` §3.4.
