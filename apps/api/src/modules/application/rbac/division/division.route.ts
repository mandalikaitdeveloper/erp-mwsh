import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { RequestDivisionSchema, QueryDivisionSchema, ChangeVisibilityQuerySchema, ParamDivisionSchema } from "./division.schema.js";
import {
    listDivisionsHandler,
    createDivisionHandler,
    getDivisionHandler,
    updateDivisionHandler,
    changeVisibilitiesDivisionHandler,
    hardDeleteDivisionHandler,
} from "./division.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const divisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

divisionRoute.get(
    "/",
    requireAnyPerm("system:division:manage", "system:position:manage"),
    validate("query", QueryDivisionSchema),
    listDivisionsHandler,
);

divisionRoute.post(
    "/",
    requirePerm("system:division:manage"),
    validate("json", RequestDivisionSchema),
    createDivisionHandler,
);

divisionRoute.get("/:id", requirePerm("system:division:manage"), validate("param", ParamDivisionSchema), getDivisionHandler);
divisionRoute.patch(
    "/:id",
    requirePerm("system:division:manage"),
    validate("param", ParamDivisionSchema),
    validate("json", RequestDivisionSchema.partial()),
    updateDivisionHandler,
);

divisionRoute.patch(
    "/:id/visibility",
    requirePerm("system:division:manage"),
    validate("param", ParamDivisionSchema),
    validate("query", ChangeVisibilityQuerySchema),
    changeVisibilitiesDivisionHandler,
);
divisionRoute.delete("/:id/hard", requirePerm("system:division:manage"), validate("param", ParamDivisionSchema), hardDeleteDivisionHandler);

export default divisionRoute;
