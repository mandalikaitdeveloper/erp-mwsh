import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RunForecastRequestSchema, QueryForecastSchema, ParamForecastSchema, DetailForecastQuerySchema,
    FinalizeForecastRequestSchema, DeleteForecastByPeriodQuerySchema,
    UpdateManualForecastRequestSchema, UpsertSafetyRatioRequestSchema, ForecastSettingRequestSchema,
} from "./forecast.schema.js";
import {
    runHandler, listHandler, detailHandler, manualUpdateHandler, safetyRatioHandler,
    finalizeHandler, deleteByPeriodHandler, resetHandler, getSettingHandler, updateSettingHandler,
} from "./forecast.controller.js";
import type { RequestUser } from "../../../types/index.js";

const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths — MUST come before /:fg_id
forecastRoute.get("/settings", requirePerm("forecast:read"), getSettingHandler);
forecastRoute.put("/settings", requirePerm("forecast:settings"), validate("json", ForecastSettingRequestSchema), updateSettingHandler);

forecastRoute.post("/run", requirePerm("forecast:run"), validate("json", RunForecastRequestSchema), runHandler);
forecastRoute.patch("/manual-update", requirePerm("forecast:adjust"), validate("json", UpdateManualForecastRequestSchema), manualUpdateHandler);
forecastRoute.patch("/safety-ratio", requirePerm("forecast:adjust"), validate("json", UpsertSafetyRatioRequestSchema), safetyRatioHandler);
forecastRoute.patch("/finalize", requirePerm("forecast:finalize"), validate("json", FinalizeForecastRequestSchema), finalizeHandler);
forecastRoute.delete("/period", requirePerm("forecast:finalize"), validate("query", DeleteForecastByPeriodQuerySchema), deleteByPeriodHandler);
forecastRoute.delete("/reset/:fg_id", requirePerm("forecast:adjust"), validate("param", ParamForecastSchema), resetHandler);

forecastRoute.get("/", requirePerm("forecast:read"), validate("query", QueryForecastSchema), listHandler);

// Parameterized routes last
forecastRoute.get("/:fg_id", requirePerm("forecast:read"), validate("param", ParamForecastSchema), validate("query", DetailForecastQuerySchema), detailHandler);

export default forecastRoute;
