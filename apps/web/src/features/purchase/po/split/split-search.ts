import { z } from "zod";

/** URL search of `/purchase/po/$slug/split`: only `kind=priority` has a page; the route redirects every other value (draft-move-panel ui.md → Screens). */
export const SplitSearchSchema = z.object({
    kind: z.literal("priority").optional(),
}).strict();
export type SplitSearchDTO = z.infer<typeof SplitSearchSchema>;
