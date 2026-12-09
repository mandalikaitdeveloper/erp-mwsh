import { z } from "zod";
import { ForecastModelDecisionReasonEnumSchema, ITEM_TYPE } from "../../enums.js";
import { zDate } from "../../lib/boundary.js";
import { ForecastDisplayModelSchema } from "../model-label.js";
import { ParamForecastRmSchema } from "./rm-forecast.schema.js";

// Contract of `GET /forecast/rm/:item_id/model-history` (BR9, BR10; docs/modules/forecast/model-switch-margin/api.md).
// The path is `ParamForecastRmSchema`; the response follows "Model history response".

/** The read returns at most this many decisions of one item, newest period first (BR10). */
export const RM_MODEL_HISTORY_MAX_ITEMS = 36;

// MAPE in percent, the 2-decimal value the run compared (BR13). Mirrors rm_forecast_model_decisions_mape_check.
const decisionMape = z.number().min(0);

// Model fields use concrete models only: never AUTO or PERCENTAGE (rm_forecast_model_decisions_concrete_model_check).
export const ResponseRmModelHistoryItemSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
  previous_model: ForecastDisplayModelSchema.nullable(),
  previous_mape: decisionMape.nullable(),
  best_model: ForecastDisplayModelSchema.nullable(),
  best_mape: decisionMape.nullable(),
  chosen_model: ForecastDisplayModelSchema,
  chosen_mape: decisionMape.nullable(),
  reason: ForecastModelDecisionReasonEnumSchema,
  margin_used: z.number().min(0).max(100),
  threshold_used: z.number().min(0).max(999.99).nullable(),
  updated_at: zDate,
});
export type ResponseRmModelHistoryItemDTO = z.infer<typeof ResponseRmModelHistoryItemSchema>;

export const ResponseRmModelHistorySchema = z.object({
  item_id: ParamForecastRmSchema.shape.item_id,
  sku: z.string(),
  name: z.string(),
  item_type: z.enum(ITEM_TYPE),
  items: z.array(ResponseRmModelHistoryItemSchema).max(RM_MODEL_HISTORY_MAX_ITEMS),
});
export type ResponseRmModelHistoryDTO = z.infer<typeof ResponseRmModelHistorySchema>;
