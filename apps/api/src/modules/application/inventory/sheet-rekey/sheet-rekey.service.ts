import { enqueueFGSheetResyncAll } from "../fg/sheet/sheet.queue.js";
import { enqueueRMSheetResyncAll } from "../rm/sheet/sheet.queue.js";
import type { ItemSheetRekeyResult } from "./sheet-rekey.schema.js";

/**
 * The release rekey (flow.md IM20, plan T6). The FG and RM resync-all jobs rewrite each sheet from `items`
 * with the canonical slug in column A, the "SKU" header, and a clear of every row below the data, so the
 * rows keyed by an old RM slug of a merged pair are replaced. The rekey runs them on their own sheet
 * queues, whose `concurrency: 1` keeps every write to one sheet serialized (sheet-sync lock model).
 * A resync already running counts as done: it reads `items` at its start.
 */
export const processItemSheetRekey = async (): Promise<ItemSheetRekeyResult> => {
    const fg = await enqueueFGSheetResyncAll();
    const rm = await enqueueRMSheetResyncAll();
    return { fg, rm };
};
