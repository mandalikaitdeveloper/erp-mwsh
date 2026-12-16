import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCPenyerahanSchema, QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema, RequestQCPenyerahanReverseSchema, RequestQCPenyerahanSchema } from "./penyerahan.schema.js";
import { createHandler, detailHandler, listHandler, listLotsHandler, reverseHandler } from "./penyerahan.controller.js";

// Each request also needs the PO category read key of its lots; the service checks it (S05, lot-release AB4).
const penyerahanRoute = new Hono<{ Variables: { user: RequestUser } }>();

penyerahanRoute.get("/", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanSchema), listHandler);
penyerahanRoute.post("/", requirePerm(PERMISSIONS.qc.penyerahanSubmit), validate("json", RequestQCPenyerahanSchema), createHandler);
// Before "/:slug", so "lots" is never read as a slug.
penyerahanRoute.get("/lots", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanLotSchema), listLotsHandler);
penyerahanRoute.get("/:slug", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("param", ParamQCPenyerahanSchema), detailHandler);
penyerahanRoute.post(
    "/:slug/reverse", requirePerm(PERMISSIONS.qc.penyerahanReverse), validate("param", ParamQCPenyerahanSchema), validate("json", RequestQCPenyerahanReverseSchema), reverseHandler,
);

export default penyerahanRoute;
