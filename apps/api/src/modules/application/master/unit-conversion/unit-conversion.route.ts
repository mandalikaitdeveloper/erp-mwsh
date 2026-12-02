import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "../../../../lib/permissions.js";
import {
    QueryConvertUnitSchema,
    QueryUnitConversionSchema,
    RequestCreateUnitConversionSchema,
    RequestUnitConversionParamSchema,
    RequestUpdateUnitConversionSchema,
} from "./unit-conversion.schema.js";
import {
    convertHandler,
    createHandler,
    deleteHandler,
    detailHandler,
    listHandler,
    updateHandler,
} from "./unit-conversion.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const unitConversionRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Global lookup read (S01 exception, user Q14): any active account reads the conversion list.
unitConversionRoute.get(
    "/",
    validate("query", QueryUnitConversionSchema),
    listHandler,
);
// A6: the item forms read one conversion to show the unit lines, so an item write key reads it too.
unitConversionRoute.get(
    "/:id",
    requireAnyPerm(PERMISSIONS.master.unitRead, PERMISSIONS.item.fgWrite, PERMISSIONS.item.rmWrite),
    validate("param", RequestUnitConversionParamSchema),
    detailHandler,
);
unitConversionRoute.get(
    "/:id/convert",
    requirePerm(PERMISSIONS.master.unitRead),
    validate("param", RequestUnitConversionParamSchema),
    validate("query", QueryConvertUnitSchema),
    convertHandler,
);
unitConversionRoute.post(
    "/",
    requirePerm(PERMISSIONS.master.unitCreate),
    validate("json", RequestCreateUnitConversionSchema),
    createHandler,
);
unitConversionRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.master.unitUpdate),
    validate("param", RequestUnitConversionParamSchema),
    validate("json", RequestUpdateUnitConversionSchema),
    updateHandler,
);
unitConversionRoute.delete(
    "/:id",
    requirePerm(PERMISSIONS.master.unitDelete),
    validate("param", RequestUnitConversionParamSchema),
    deleteHandler,
);

export default unitConversionRoute;
