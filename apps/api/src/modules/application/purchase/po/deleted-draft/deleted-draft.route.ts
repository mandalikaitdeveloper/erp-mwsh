import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema, RequestPurchaseOrderDeleteSchema } from "../po.schema.js";
import { ParamPurchaseOrderDeletionAuditSchema, QueryPurchaseOrderDeletionAuditSchema } from "./deleted-draft.schema.js";
import { deleteDraftHandler, deletedDraftDetailHandler, listDeletedDraftsHandler } from "./deleted-draft.controller.js";
import workOrderReturnRoute from "../work-order-return/work-order-return.route.js";

const deletedDraftRoute = new Hono<{ Variables: { user: RequestUser } }>();
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const deletePermissions = [PERMISSIONS.purchase.fragranceDelete, PERMISSIONS.purchase.importDelete, PERMISSIONS.purchase.localDelete] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

deletedDraftRoute.get("/deleted-drafts", requireAnyPerm(...readPermissions), validate("query", QueryPurchaseOrderDeletionAuditSchema, 400), listDeletedDraftsHandler);
deletedDraftRoute.get("/deleted-drafts/:id", requireAnyPerm(...readPermissions), validate("param", ParamPurchaseOrderDeletionAuditSchema, 400), deletedDraftDetailHandler);
deletedDraftRoute.delete("/:slug", requireAnyPerm(...deletePermissions), validate("param", slugSchema, 400), validate("json", RequestPurchaseOrderDeleteSchema, 400), deleteDraftHandler);

deletedDraftRoute.route("/", workOrderReturnRoute);

export default deletedDraftRoute;
