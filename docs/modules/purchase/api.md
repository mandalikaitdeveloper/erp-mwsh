# Purchase — approval hierarchy API

Contract source: `packages/shared/src/purchase/po/po.schema.ts`, `packages/shared/src/purchase/approval/approval.schema.ts`. Routes: `apps/api/src/modules/application/purchase/po/po.route.ts`.

| Method | Path | Permission | Success | Change | Errors added | Status |
|---|---|---|---|---|---|---|
| POST | `/:slug/approve` | `requireAnyPerm(...approve keys)` + category key in service | 200 | BR1–BR7 | 403 `PURCHASE_APPROVAL_HIERARCHY` | implemented |
| POST | `/:slug/request-correction` | same | 200 | BR1–BR7 | 403 `PURCHASE_APPROVAL_HIERARCHY` | implemented |
| GET | `/approvals` | same | 200 | lists only PO the actor may decide | – | implemented |
| GET | `/:slug` | category `read` | 200 | response gains `viewer_can_decide` | – | implemented |

Contract change (H06, additive): `ResponsePurchaseOrderSchema`
(`packages/shared/src/purchase/po/po.schema.ts:512-540`) is shared by the list and the detail.
It gains `viewer_can_decide: z.boolean().optional()`. Only `GET /:slug` sets it: `true` when the
PO is `PENDING_APPROVAL`, the caller holds the category approve key, and BR1–BR4 pass;
otherwise `false`. List responses omit it. No Prisma schema change and no new permission key.

Postman: add the 403 code to the approve and correction item descriptions, and the field to the
detail item description.
