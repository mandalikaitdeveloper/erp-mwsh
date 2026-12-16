import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCPenyerahanSchema, QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema } from "./penyerahan.schema.js";
import { detailHandler, listHandler, listLotsHandler } from "./penyerahan.controller.js";

// Each request also needs the PO category read key of its lots; the service checks it (S05, lot-release AB4).
const penyerahanRoute = new Hono<{ Variables: { user: RequestUser } }>();

penyerahanRoute.get("/", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanSchema), listHandler);
// Before "/:slug", so "lots" is never read as a slug.
penyerahanRoute.get("/lots", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanLotSchema), listLotsHandler);
penyerahanRoute.get("/:slug", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("param", ParamQCPenyerahanSchema), detailHandler);

export default penyerahanRoute;
