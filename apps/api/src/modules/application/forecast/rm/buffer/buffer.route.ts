import { Hono } from "hono";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamRmForecastBufferSchema,
    QueryRmForecastBufferSchema,
    RequestRmForecastBufferSchema,
    RequestUpdateRmForecastBufferSchema,
} from "./buffer.schema.js";
import { activeHandler, createHandler, deleteHandler, listHandler, updateHandler } from "./buffer.controller.js";

const bufferRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The settings page opens with forecast:read; the Forecast RM page reads with forecast:rm:read.
bufferRoute.get("/", requireAnyPerm("forecast:read", "forecast:rm:read"), validate("query", QueryRmForecastBufferSchema), listHandler);
// Registered before /:id so "active" is not taken as a buffer id.
bufferRoute.get("/active", requireAnyPerm("forecast:read", "forecast:rm:read"), activeHandler);
bufferRoute.post("/", requirePerm("forecast:rm:buffer"), validate("json", RequestRmForecastBufferSchema), createHandler);
bufferRoute.patch(
    "/:id",
    requirePerm("forecast:rm:buffer"),
    validate("param", ParamRmForecastBufferSchema),
    validate("json", RequestUpdateRmForecastBufferSchema),
    updateHandler,
);
bufferRoute.delete("/:id", requirePerm("forecast:rm:buffer"), validate("param", ParamRmForecastBufferSchema), deleteHandler);

export default bufferRoute;
