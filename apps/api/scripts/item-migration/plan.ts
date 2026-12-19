import type { Prisma } from "@prisma/client";
import { collectBlockers, resolveMapping, type AppliedMapping, type Blocker, type LegacySnapshot } from "./blockers.js";
import { buildIdentityMap, type IdentityMap } from "./identity-map.js";
import type { MappingRefusal, MappingRow } from "./mapping-file.js";
import type { SkippedStock } from "./carried-stock.js";
import { readCutoverMonth } from "./preconditions.js";
import type { PlannedCounts } from "./report.js";
import { loadSnapshot } from "./snapshot.js";

/** Everything steps 2–3 of flow.md §2 find: the source snapshot, the identity map, the mapping rows, and the open blockers. */
export type Plan = {
    month: string;
    snapshot: LegacySnapshot;
    applied: AppliedMapping;
    identity: IdentityMap;
    refusals: MappingRefusal[];
    blockers: Blocker[];
    planned: PlannedCounts;
    /** Carried balances of items in Trash: the script posts none of them (Q40). */
    stock_skipped_trash: SkippedStock[];
};

/**
 * Reads the legacy source and builds the plan. Read-only: the dry run runs it in a READ ONLY transaction and the
 * apply run runs it again inside its write transaction (D14). `rows` and `fileRefusals` come from the mapping file.
 */
export async function readPlan(
    tx: Pick<Prisma.TransactionClient, "$queryRaw" | "finishGood" | "rawMaterial" | "supplierMaterial">,
    mapping: { rows: readonly MappingRow[]; refusals: readonly MappingRefusal[] },
): Promise<Plan> {
    const month = await readCutoverMonth(tx);
    const { snapshot, counts, stock_skipped_trash } = await loadSnapshot(tx, month);
    const { applied, refusals: semantic } = resolveMapping(mapping.rows, snapshot);
    const refusals = [...mapping.refusals, ...semantic].sort((a, b) => a.line - b.line);
    const blockers = collectBlockers(snapshot, applied);
    const identity = buildIdentityMap(snapshot, { sku: applied.sku, status: applied.status });
    const planned: PlannedCounts = {
        ...counts,
        items: identity.items.length,
        items_fg: identity.items.filter((item) => item.type === "FG").length,
        items_rm: identity.items.filter((item) => item.type === "RM").length,
    };
    return { month, snapshot, applied, identity, refusals, blockers, planned, stock_skipped_trash };
}
