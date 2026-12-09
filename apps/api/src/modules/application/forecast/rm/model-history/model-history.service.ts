import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { EXCLUDED_FORECAST_SKUS } from "@erp/shared/forecast/rm/planning-constants";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  RM_MODEL_HISTORY_MAX_ITEMS,
  ResponseRmModelHistorySchema,
  type ResponseRmModelHistoryDTO,
} from "./model-history.schema.js";

// MAPE, margin, and threshold columns hold the 2-decimal values the run compared (BR13); the contract carries numbers.
const decimalOrNull = (value: Prisma.Decimal | null): number | null =>
  value === null ? null : Number(value);

/** Model decisions of one item, newest run period first, at most 36 (BR10, D-3). Old RM decisions never show (BR3). */
export const listModelHistory = async (itemId: string): Promise<ResponseRmModelHistoryDTO> => {
  const item = await prisma.item.findFirst({
    where: {
      id: itemId,
      deleted_at: null,
      sku: { notIn: [...EXCLUDED_FORECAST_SKUS] },
      OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
    },
    select: { id: true, sku: true, name: true, type: true },
  });
  if (!item) throw new NotFoundError("Item tidak ditemukan / tidak eligible forecast");

  // The unique index (item_id, year, month) serves this read in reverse order.
  const decisions = await prisma.rmForecastModelDecision.findMany({
    where: { item_id: item.id },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    take: RM_MODEL_HISTORY_MAX_ITEMS,
    select: {
      year: true, month: true,
      previous_model: true, previous_mape: true,
      best_model: true, best_mape: true,
      chosen_model: true, chosen_mape: true,
      reason: true, margin_used: true, threshold_used: true,
      updated_at: true,
    },
  });

  return ResponseRmModelHistorySchema.parse({
    item_id: item.id,
    sku: item.sku,
    name: item.name,
    item_type: item.type,
    items: decisions.map((decision) => ({
      ...decision,
      previous_mape: decimalOrNull(decision.previous_mape),
      best_mape: decimalOrNull(decision.best_mape),
      chosen_mape: decimalOrNull(decision.chosen_mape),
      margin_used: Number(decision.margin_used),
      threshold_used: decimalOrNull(decision.threshold_used),
    })),
  });
};
