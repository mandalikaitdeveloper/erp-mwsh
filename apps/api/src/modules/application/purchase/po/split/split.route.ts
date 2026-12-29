import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { RequestSplitPreviewSchema, RequestSplitSchema } from "./split.schema.js";
import { previewHandler, splitHandler } from "./split.controller.js";

const splitRoute = new Hono<{ Variables: { user: RequestUser } }>();
// The three write keys; the service checks the category of the PO (S05, api.md → Endpoints).
const writePermissions = [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

// The strict requests of `@erp/shared` refuse unknown keys with 400 (AB2, S10); the preview path comes first.
splitRoute.post("/:slug/split/preview", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestSplitPreviewSchema, 400), previewHandler);
splitRoute.post("/:slug/split", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestSplitSchema, 400), splitHandler);

export default splitRoute;
