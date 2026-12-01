import type { Prisma } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import {
  RM_MODEL_HISTORY_MAX_ITEMS,
  ResponseRmModelHistorySchema,
  type ResponseRmModelHistoryDTO,
} from "./model-history.schema.js";

// MAPE, margin, and threshold columns hold the 2-decimal values the run compared (BR13); the contract carries numbers.
const decimalOrNull = (value: Prisma.Decimal | null): number | null =>
  value === null ? null : Number(value);

/** Model decisions of one RM, newest run period first, at most 36 (BR10, D-3). */
export const listModelHistory = async (rmSlug: string): Promise<ResponseRmModelHistoryDTO> => {
  const rm = await prisma.rawMaterial.findFirst({
    where: { slug: rmSlug, deleted_at: null },
    select: { id: true, slug: true, barcode: true, name: true },
  });
  if (!rm) throw new NotFoundError("RM tidak ditemukan");

  // The unique index (rm_id, year, month) serves this read in reverse order.
  const decisions = await prisma.rmForecastModelDecision.findMany({
    where: { rm_id: rm.id },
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
    rm_slug: rm.slug,
    rm_code: rm.barcode,
    rm_name: rm.name,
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
