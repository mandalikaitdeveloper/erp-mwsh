import type { Prisma } from "@prisma/client";
import type { AppliedMapping, LegacySnapshot } from "./blockers.js";
import type { ControlTotal } from "./control-totals.js";
import type { IdentityMap } from "./identity-map.js";
import type { PairOverlay } from "./pair-overlay.js";

/** The actor of every row the script writes (data.md §1). */
export const SCRIPT_ACTOR = "system:item-migration";

/** Rows per `createMany` statement (backend-database: chunks of 500). */
export const CHUNK_SIZE = 500;

/** One line of the report map (BR11): an old FG or RM id and the item it became. */
export type ItemMapEntry = { source: "FG" | "RM"; old_id: string; item_id: string; sku: string };

/** What one write stage knows. Stages 3–5 (T8, T9) read `itemIdByRef` and add their own state to a later stage. */
export type StageContext = {
    tx: Prisma.TransactionClient;
    /** Cutover month, `YYYY-MM-01`. */
    month: string;
    snapshot: LegacySnapshot;
    applied: AppliedMapping;
    identity: IdentityMap;
    /** The PAIR, UNIT, and OTHERS rows of the mapping file (Q42). The legacy tables stay as they are. */
    overlay: PairOverlay;
    /** Item `ref` (`FG:<id>` or `RM:<id>`) → the id of the new item. Stage 1 fills it. */
    itemIdByRef: Map<string, string>;
    /** Stage 3 fills it: the map of every old FG and RM id to its item. The run report keeps it. */
    itemMap: ItemMapEntry[];
    /** Stage 3 counts the source rows before it changes them; its control totals read them (table → rows with an old key). */
    keyRowsBefore: Map<string, number>;
    /** The history stage (S12f) records what it read before it converted the LEGACY documents; its control totals read it. */
    history?: HistoryBefore;
};

/** What the history stage reads before stages 6b–6f change the source (the source side of its control totals, BR35). */
export type HistoryBefore = {
    /** `live_balance_hash` before the stages (6a, AB8). */
    balance_hash: string;
    opname_ids: string[];
    transfer_ids: string[];
    condition_document_ids: string[];
    opname_lines: number;
    transfer_lines: number;
    /** Live attachments of the legacy condition documents (the deleted ones are not copied). */
    attachments: number;
    opname_line_hash: string;
    transfer_line_hash: string;
    receipt_links: number;
};

/**
 * One stage of the apply transaction. `run` writes; `totals` reads the source and the target after every stage
 * ran, so the control totals describe the final state of the transaction (flow.md §2 step 5).
 * To add a stage, write a module that exports a `Stage` and add it to `STAGES` in `apply.ts`.
 */
export type Stage = {
    name: string;
    run(context: StageContext): Promise<void>;
    totals(context: StageContext): Promise<ControlTotal[]>;
};

/** A refusal found inside the write transaction. The run stops, rolls back, and exits 1 with these lines. */
export class MigrationRefusal extends Error {
    constructor(readonly lines: readonly string[]) {
        super(lines.join("\n"));
        this.name = "MigrationRefusal";
    }
}

export function chunksOf<T>(rows: readonly T[], size: number = CHUNK_SIZE): T[][] {
    const chunks: T[][] = [];
    for (let index = 0; index < rows.length; index += size) chunks.push(rows.slice(index, index + size));
    return chunks;
}

/** One number of an aggregate query as the string of a control total. */
export const asTotal = (value: number | bigint | string | null): string => String(value ?? 0);
