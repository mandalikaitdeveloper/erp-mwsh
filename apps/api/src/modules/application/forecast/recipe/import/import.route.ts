import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamFGRecipeImportSchema, RequestFGRecipeImportSchema } from "./import.schema.js";
import { executeHandler, getPreviewHandler, getStatusHandler, previewHandler } from "./import.controller.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("forecast:recipe:write"), previewHandler);
importRoute.get("/preview/:import_id", requirePerm("forecast:recipe:write"), validate("param", ParamFGRecipeImportSchema), getPreviewHandler);
importRoute.post("/execute", requirePerm("forecast:recipe:write"), validate("json", RequestFGRecipeImportSchema), executeHandler);
importRoute.get("/status/:import_id", requirePerm("forecast:recipe:write"), validate("param", ParamFGRecipeImportSchema), getStatusHandler);

export default importRoute;
