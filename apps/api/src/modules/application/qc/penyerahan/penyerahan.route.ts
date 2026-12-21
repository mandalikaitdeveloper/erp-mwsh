import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCPenyerahanSchema, QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema, RequestQCPenyerahanReceiveSchema, RequestQCPenyerahanReverseSchema, RequestQCPenyerahanSchema } from "./penyerahan.schema.js";
import { createHandler, detailHandler, listHandler, listLotsHandler, receiveHandler, reverseHandler } from "./penyerahan.controller.js";

// Each request also needs the PO category read key of its lots, or it receives goods for a warehouse of the actor; the service
// checks it (S05, lot-release AB4, final-decision BR39).
const penyerahanRoute = new Hono<{ Variables: { user: RequestUser } }>();

penyerahanRoute.get("/", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanSchema), listHandler);
penyerahanRoute.post("/", requirePerm(PERMISSIONS.qc.penyerahanSubmit), forbidActAs, validate("json", RequestQCPenyerahanSchema), createHandler);
// Before "/:slug", so "lots" is never read as a slug.
penyerahanRoute.get("/lots", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanLotSchema), listLotsHandler);
penyerahanRoute.get("/:slug", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("param", ParamQCPenyerahanSchema), detailHandler);
penyerahanRoute.post(
    "/:slug/receive", requirePerm(PERMISSIONS.qc.penyerahanReceive), forbidActAs, validate("param", ParamQCPenyerahanSchema), validate("json", RequestQCPenyerahanReceiveSchema), receiveHandler,
);
penyerahanRoute.post(
    "/:slug/reverse", requirePerm(PERMISSIONS.qc.penyerahanReverse), forbidActAs, validate("param", ParamQCPenyerahanSchema), validate("json", RequestQCPenyerahanReverseSchema), reverseHandler,
);

export default penyerahanRoute;
