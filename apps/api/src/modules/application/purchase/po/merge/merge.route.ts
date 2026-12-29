import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestMergePreviewSchema, RequestMergeSchema } from "./merge.schema.js";
import { mergeHandler, previewHandler } from "./merge.controller.js";

const mergeRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The route lets any writer in; the service checks the `:write` key of each draft category (S05, AB4).
const writePermissions = [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite] as const;

mergeRoute.post("/merge/preview", requireAnyPerm(...writePermissions), validate("json", RequestMergePreviewSchema, 400), previewHandler);
mergeRoute.post("/merge", requireAnyPerm(...writePermissions), validate("json", RequestMergeSchema, 400), mergeHandler);

export default mergeRoute;
