import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import { QuerySupplierOptionsSchema, RequestSupplierChangePreviewSchema, RequestSupplierChangeSchema } from "./supplier-change.schema.js";
import { changeHandler, previewHandler, supplierOptionsHandler } from "./supplier-change.controller.js";

const supplierChangeRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The three `:write` keys open the routes; the service checks `:write` of the PO category and of the new supplier category (BR6, S05).
// Act-as is allowed (README Actors): no `forbidActAs`.
const writePermissions = [PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.localWrite] as const;
const slugSchema = ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true });

supplierChangeRoute.get("/:slug/supplier-options", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("query", QuerySupplierOptionsSchema, 400), supplierOptionsHandler);
supplierChangeRoute.post("/:slug/supplier-change/preview", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestSupplierChangePreviewSchema, 400), previewHandler);
supplierChangeRoute.post("/:slug/supplier-change", requireAnyPerm(...writePermissions), validate("param", slugSchema, 400), validate("json", RequestSupplierChangeSchema, 400), changeHandler);

export default supplierChangeRoute;
