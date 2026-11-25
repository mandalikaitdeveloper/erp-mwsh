import type { FlowExplain } from "./explain.js";

/** The explain result of one case, or the reason that EXPLAIN failed for it. */
export type ExplainRecord = FlowExplain | { error: string };
