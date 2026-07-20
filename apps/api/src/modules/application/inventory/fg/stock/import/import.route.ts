import { Hono } from "hono";
import { requirePerm } from "../../../../../../middleware/permission.js";
import { validate } from "../../../../../../lib/validator.js";
import {
  RequestExecuteFGStockImportSchema,
  ParamFGStockImportSchema,
} from "./import.schema.js";
import {
  previewHandler,
  getPreviewHandler,
  executeHandler,
  getStatusHandler,
} from "./import.controller.js";
import type { RequestUser } from "../../../../../../types/index.js";

const importRoute = new Hono<{ Variables: { user: RequestUser } }>();

importRoute.post("/preview", requirePerm("inventory:fg:write"), previewHandler);

importRoute.get(
  "/preview/:import_id",
  requirePerm("inventory:fg:read"),
  validate("param", ParamFGStockImportSchema),
  getPreviewHandler,
);

importRoute.post(
  "/execute",
  requirePerm("inventory:fg:write"),
  validate("json", RequestExecuteFGStockImportSchema),
  executeHandler,
);

importRoute.get(
  "/status/:import_id",
  requirePerm("inventory:fg:read"),
  validate("param", ParamFGStockImportSchema),
  getStatusHandler,
);

export default importRoute;
