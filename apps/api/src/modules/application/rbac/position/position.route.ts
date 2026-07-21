import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestPositionSchema,
    RequestPositionPermissionSchema,
    QueryPositionSchema,
    ParamPositionSchema,
} from "./position.schema.js";
import {
    listPositionsHandler,
    createPositionHandler,
    getPositionHandler,
    updatePositionHandler,
    updatePositionPermissionsHandler,
    softDeletePositionHandler,
    hardDeletePositionHandler,
} from "./position.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const positionRoute = new Hono<{ Variables: { user: RequestUser } }>();

positionRoute.get(
    "/",
    requirePerm("system:position:manage"),
    validate("query", QueryPositionSchema),
    listPositionsHandler,
);
positionRoute.post(
    "/",
    requirePerm("system:position:manage"),
    validate("json", RequestPositionSchema),
    createPositionHandler,
);
positionRoute.get("/:id", requirePerm("system:position:manage"), validate("param", ParamPositionSchema), getPositionHandler);
positionRoute.patch(
    "/:id",
    requirePerm("system:position:manage"),
    validate("param", ParamPositionSchema),
    validate("json", RequestPositionSchema.omit({ permissions: true }).partial()),
    updatePositionHandler,
);
positionRoute.put(
    "/:id/permissions",
    requirePerm("system:position:manage"),
    validate("param", ParamPositionSchema),
    validate("json", RequestPositionPermissionSchema),
    updatePositionPermissionsHandler,
);
positionRoute.delete("/:id", requirePerm("system:position:manage"), validate("param", ParamPositionSchema), softDeletePositionHandler);
positionRoute.delete("/:id/hard", requirePerm("system:position:manage"), validate("param", ParamPositionSchema), hardDeletePositionHandler);

export default positionRoute;
