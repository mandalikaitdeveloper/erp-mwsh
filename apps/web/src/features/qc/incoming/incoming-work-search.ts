import { z } from "zod";
import { parseListSearch } from "@/lib/list-search";

const IncomingWorkSearchSchema = z.object({ lot: z.string().optional(), step: z.enum(["count", "quality", "final"]).optional() });
/** The work that the Incoming page opens at once: "Putuskan" of Penyerahan leads to one step of one lot (final-decision BR36). */
export type IncomingWorkSearch = z.infer<typeof IncomingWorkSearchSchema>;
export const parseIncomingWorkSearch = (search: Record<string, unknown>): IncomingWorkSearch => parseListSearch(IncomingWorkSearchSchema, search);
