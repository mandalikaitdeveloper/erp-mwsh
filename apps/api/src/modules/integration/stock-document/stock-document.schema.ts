import { z } from "zod";

export * from "@erp/shared/integration/stock-document/stock-document.schema";

// Internal: the lines JSON on the header, read back for a replay (movement_ids in line order).
export const StoredStockDocumentLinesSchema = z.array(z.object({ movement_id: z.uuid() }));
export type StoredStockDocumentLinesDTO = z.input<typeof StoredStockDocumentLinesSchema>;
