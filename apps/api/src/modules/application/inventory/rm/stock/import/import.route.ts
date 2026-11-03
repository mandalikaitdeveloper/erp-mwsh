import { Hono } from "hono";
import { requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import {
  RequestExecuteRMStockImportSchema,
  ParamRMStockImportSchema,
} from "./import.schema.js";
import {
  previewHandler,
  getPreviewHandler,
  executeHandler,
  getStatusHandler,
  templateHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.get("/template", requirePerm("inventory:rm-stock:write"), templateHandler);

importRoute.post("/preview", requirePerm("inventory:rm-stock:write"), previewHandler);

importRoute.get(
  "/preview/:import_id",
  requirePerm("inventory:rm-stock:read"),
  validate("param", ParamRMStockImportSchema),
  getPreviewHandler,
);

importRoute.post(
  "/execute",
  requirePerm("inventory:rm-stock:write"),
  validate("json", RequestExecuteRMStockImportSchema),
  executeHandler,
);

importRoute.get(
  "/status/:import_id",
  requirePerm("inventory:rm-stock:read"),
  validate("param", ParamRMStockImportSchema),
  getStatusHandler,
);

export default importRoute;
