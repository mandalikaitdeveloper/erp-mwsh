import { z } from "zod";

export const SPLIT_KINDS = ["lines", "priority"] as const;
export type SplitKind = (typeof SPLIT_KINDS)[number];

/** URL search of `/purchase/po/$slug/split` (ui.md → List state in the URL). */
export const SplitSearchSchema = z.object({
    kind: z.enum(SPLIT_KINDS).default("lines"),
}).strict();
export type SplitSearchDTO = z.infer<typeof SplitSearchSchema>;
