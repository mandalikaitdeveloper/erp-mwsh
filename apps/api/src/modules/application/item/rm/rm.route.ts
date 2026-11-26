import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import {
    createRMItemHandler,
    detailRMItemHandler,
    listRMItemsHandler,
    updateRMItemHandler,
} from "./rm.controller.js";
import { ParamItemSchema, QueryItemSchema, RequestCreateRmItemSchema, RequestUpdateRmItemSchema } from "./rm.schema.js";

const rmRoute = new Hono();

rmRoute.get("/", requirePerm(PERMISSIONS.item.rmRead), validate("query", QueryItemSchema), listRMItemsHandler);
rmRoute.get("/:id", requirePerm(PERMISSIONS.item.rmRead), validate("param", ParamItemSchema), detailRMItemHandler);
rmRoute.post("/", requirePerm(PERMISSIONS.item.rmWrite), validate("json", RequestCreateRmItemSchema), createRMItemHandler);
rmRoute.put(
    "/:id",
    requirePerm(PERMISSIONS.item.rmWrite),
    validate("param", ParamItemSchema),
    validate("json", RequestUpdateRmItemSchema),
    updateRMItemHandler,
);

export default rmRoute;
