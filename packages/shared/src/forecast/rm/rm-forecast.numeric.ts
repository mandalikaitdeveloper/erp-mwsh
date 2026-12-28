import { z } from "zod";

export const Decimal18x2Schema = z.number()
  .finite()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER / 100)
  // Decimal text avoids multiplication rounding for large valid quantities.
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value)), {
    message: "Maksimal 2 angka desimal",
  });

/**
 * The quantity of a Work Order: the 18,2 decimal with the upper bound of a PO line quantity (`PurchaseQuantitySchema`). The approve
 * of a Recommendation copies the remainder of a WO to a Draft PO line, so a WO above the bound would make a line that the PO
 * replace contract refuses (recommendation-approval BR28; CODE branch review B2-R1-F2).
 */
export const WORK_ORDER_QUANTITY_MAX = 1_000_000_000;
export const WorkOrderQuantitySchema = Decimal18x2Schema.max(WORK_ORDER_QUANTITY_MAX, "Kuantitas maksimal 1.000.000.000");
