import { z } from "zod";

// BE-internal job payload (J04): no ids or rows; the job rewrites both sheets from `items`.
export const ItemSheetRekeyJobSchema = z.object({ reason: z.literal("item-master-release") }).strict();
export type ItemSheetRekeyJobDTO = z.infer<typeof ItemSheetRekeyJobSchema>;

export type SheetRekeyTrigger = "queued" | "already_running" | "disabled";
export type ItemSheetRekeyResult = { fg: SheetRekeyTrigger; rm: SheetRekeyTrigger };
