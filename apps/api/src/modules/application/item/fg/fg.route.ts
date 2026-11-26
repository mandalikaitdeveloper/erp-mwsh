import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    createFGItemHandler,
    detailFGItemHandler,
    listFGItemsHandler,
    updateFGItemHandler,
} from "./fg.controller.js";
import { ParamItemSchema, QueryItemSchema, RequestCreateFgItemSchema, RequestUpdateFgItemSchema } from "./fg.schema.js";

const fgRoute = new Hono();

fgRoute.get("/", requirePerm(PERMISSIONS.item.fgRead), validate("query", QueryItemSchema), listFGItemsHandler);
fgRoute.get("/:id", requirePerm(PERMISSIONS.item.fgRead), validate("param", ParamItemSchema), detailFGItemHandler);
fgRoute.post("/", requirePerm(PERMISSIONS.item.fgWrite), validate("json", RequestCreateFgItemSchema), createFGItemHandler);
fgRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.item.fgWrite),
    validate("param", ParamItemSchema),
    validate("json", RequestUpdateFgItemSchema),
    updateFGItemHandler,
);

export default fgRoute;
