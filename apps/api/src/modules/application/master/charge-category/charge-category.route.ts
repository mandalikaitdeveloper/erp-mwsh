import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import { PERMISSIONS } from "../../../../lib/permissions.js";
import { ParamChargeCategorySchema, QueryChargeCategorySchema, RequestChargeCategoryBaseSchema, RequestChargeCategorySchema } from "./charge-category.schema.js";
import { createHandler, deleteHandler, detailHandler, listHandler, updateHandler } from "./charge-category.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const chargeCategoryRoute = new Hono<{ Variables: { user: RequestUser } }>();

chargeCategoryRoute.get("/", requirePerm(PERMISSIONS.master.chargeCategoryRead), validate("query", QueryChargeCategorySchema), listHandler);
chargeCategoryRoute.post("/", requirePerm(PERMISSIONS.master.chargeCategoryCreate), validate("json", RequestChargeCategorySchema), createHandler);
chargeCategoryRoute.get("/:id", requirePerm(PERMISSIONS.master.chargeCategoryRead), validate("param", ParamChargeCategorySchema), detailHandler);
chargeCategoryRoute.put("/:id", requirePerm(PERMISSIONS.master.chargeCategoryUpdate), validate("param", ParamChargeCategorySchema), validate("json", RequestChargeCategoryBaseSchema.partial()), updateHandler);
chargeCategoryRoute.delete("/:id", requirePerm(PERMISSIONS.master.chargeCategoryDelete), validate("param", ParamChargeCategorySchema), deleteHandler);

export default chargeCategoryRoute;
