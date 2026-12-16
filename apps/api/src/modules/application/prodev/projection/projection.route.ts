import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    bomHandler, createHandler, deleteHandler, detailHandler, finishHandler, listHandler, salesHandler, updateHandler,
} from "./projection.controller.js";
import {
    ParamProdevProjectionSchema,
    QueryProdevProjectionSchema,
    RequestProdevProjectionSchema,
    RequestUpdateProdevProjectionSchema,
} from "./projection.schema.js";

const projectionRoute = new Hono<{ Variables: { user: RequestUser } }>();

// 512 KiB: up to 20 members with 100 recipe lines each (S06, S22, S9a ID7).
const projectionBodyLimit = bodyLimit({
    maxSize: 512 * 1024,
    onError: () => { throw new PayloadTooLargeError("Body melebihi 512 KiB"); },
});

projectionRoute.get("/", requirePerm(PERMISSIONS.prodev.read), validate("query", QueryProdevProjectionSchema), listHandler);
projectionRoute.post("/", requirePerm(PERMISSIONS.prodev.manage), projectionBodyLimit, validate("json", RequestProdevProjectionSchema), createHandler);
projectionRoute.get("/:id", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), detailHandler);
projectionRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.prodev.manage),
    projectionBodyLimit,
    validate("param", ParamProdevProjectionSchema),
    validate("json", RequestUpdateProdevProjectionSchema),
    updateHandler,
);
projectionRoute.delete("/:id", requirePerm(PERMISSIONS.prodev.manage), validate("param", ParamProdevProjectionSchema), deleteHandler);
projectionRoute.get("/:id/sales", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), salesHandler);
projectionRoute.get("/:id/bom", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), bomHandler);
projectionRoute.post("/:id/finish", requirePerm(PERMISSIONS.prodev.finish), validate("param", ParamProdevProjectionSchema), finishHandler);

export default projectionRoute;
