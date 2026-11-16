import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { ParamFGSupplierSchema, RequestFGSuppliersSchema } from "./fg-supplier.schema.js";
import { getSuppliersHandler, saveSuppliersHandler } from "./fg-supplier.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

// S06: at most 5 supplier rows.
const SUPPLIER_MAX_BODY_BYTES = 32 * 1024;

const fgSupplierRoute = new Hono<{ Variables: { user: RequestUser } }>();

// IM26: the "Supplier & Harga" row action of an FG-only item. Read key to read, write key to save.
fgSupplierRoute.get(
    "/:slug/suppliers",
    requirePerm(PERMISSIONS.inventory.fgRead),
    validate("param", ParamFGSupplierSchema),
    getSuppliersHandler,
);

fgSupplierRoute.put(
    "/:slug/suppliers",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    validate("param", ParamFGSupplierSchema),
    bodyLimit({ maxSize: SUPPLIER_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Body supplier melebihi 32 KiB."); } }),
    validate("json", RequestFGSuppliersSchema),
    saveSuppliersHandler,
);

export default fgSupplierRoute;
