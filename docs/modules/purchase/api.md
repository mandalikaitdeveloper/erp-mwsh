# Purchase — approval hierarchy API

Contract source: `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/approval/approval.schema.ts`. Routes: `apps/api/src/modules/application/purchase/po/po.route.ts`.

| Method | Path | Permission | Change | Errors added | Status |
|---|---|---|---|---|---|
| POST | `/:slug/approve` | `requireAnyPerm(...approve keys)` + category key in service | BR1–BR6 | 403 `PURCHASE_APPROVAL_HIERARCHY` | planned |
| POST | `/:slug/request-correction` | same | BR1–BR6 | 403 `PURCHASE_APPROVAL_HIERARCHY` | planned |
| GET | `/approvals` | same | lists only PO the actor may decide | – | planned |
| GET | `/:slug` | category `read` | response gains `viewer_can_decide: boolean` (false unless `PENDING_APPROVAL` and BR1–BR4 pass for the caller) | – | planned |

No new endpoint, no new permission key, no schema change. Postman: add the 403 code to the
approve and correction item descriptions, and the field to the detail item description.
