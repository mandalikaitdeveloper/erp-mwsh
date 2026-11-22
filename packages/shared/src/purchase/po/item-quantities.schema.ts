import { z } from "zod";

// The four PO item quantities of one coverage source (receipt flow BR15), shared by the PO, tracking, and QC incoming details.
// Leaf module: the PO, tracking, and stock-condition schemas import each other, so this file imports nothing from them.
// shipped_qty: confirmed shipments. in_qc_qty: lots still in HOLD. received_qty: supplier coverage. open_qty: what the supplier still owes.
export const PurchaseItemQuantitiesSchema = z.object({
  shipped_qty: z.number().nonnegative(),
  in_qc_qty: z.number().nonnegative(),
  received_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
});
export type PurchaseItemQuantitiesDTO = z.infer<typeof PurchaseItemQuantitiesSchema>;
