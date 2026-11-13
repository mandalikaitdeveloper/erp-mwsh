import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "../../../../lib/permissions.js";
import {
    QueryUnitSchema,
    RequestUnitBulkDeleteSchema,
    RequestUnitParamSchema,
    RequestUnitSchema,
} from "./unit.schema.js";
import {
    createHandler,
    deleteHandler,
    detailHandler,
    bulkDeleteHandler,
    listUnitsHandler,
    updateHandler,
} from "./unit.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const unitRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Global lookup read (S01 exception): any active account reads the unit list.
unitRoute.get(
    "/",
    validate("query", QueryUnitSchema),
    listUnitsHandler,
);
unitRoute.post(
    "/",
    requirePerm(PERMISSIONS.master.unitCreate),
    validate("json", RequestUnitSchema),
    createHandler,
);
unitRoute.get(
    "/:id",
    requirePerm(PERMISSIONS.master.unitRead),
    validate("param", RequestUnitParamSchema),
    detailHandler,
);
unitRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.master.unitUpdate),
    validate("param", RequestUnitParamSchema),
    validate("json", RequestUnitSchema.partial()),
    updateHandler,
);
unitRoute.delete(
    "/bulk",
    requirePerm(PERMISSIONS.master.unitDelete),
    validate("json", RequestUnitBulkDeleteSchema),
    bulkDeleteHandler,
);
unitRoute.delete(
    "/:id",
    requirePerm(PERMISSIONS.master.unitDelete),
    validate("param", RequestUnitParamSchema),
    deleteHandler,
);

export default unitRoute;
