import type { Prisma } from "@prisma/client";
import { collectBlockers, resolveMapping, type AppliedMapping, type Blocker, type LegacySnapshot } from "./blockers.js";
import { buildIdentityMap, type IdentityMap } from "./identity-map.js";
import { isOverlayKind } from "./mapping-file.js";
import { prepareOverlay, type PairOverlay } from "./pair-overlay.js";
import type { MappingRefusal, MappingRow } from "./mapping-file.js";
import type { SkippedStock } from "./carried-stock.js";
import { readCutoverMonth } from "./preconditions.js";
import type { PlannedCounts } from "./report.js";
import { loadSnapshot } from "./snapshot.js";
import type { DeletedAttachment } from "./snapshot-history.js";

/** Everything steps 2–3 of flow.md §2 find: the source snapshot, the identity map, the mapping rows, and the open blockers. */
export type Plan = {
    month: string;
    snapshot: LegacySnapshot;
    applied: AppliedMapping;
    overlay: PairOverlay;
    identity: IdentityMap;
    refusals: MappingRefusal[];
    blockers: Blocker[];
    planned: PlannedCounts;
    /** Carried balances of items in Trash: the script posts none of them (Q40). */
    stock_skipped_trash: SkippedStock[];
    /** Deleted attachments of legacy condition documents: not copied, listed (S12f, ASSUMPTION A7). */
    history_deleted_attachments: DeletedAttachment[];
};

/**
 * Reads the legacy source and builds the plan. Read-only: the dry run runs it in a READ ONLY transaction and the
 * apply run runs it again inside its write transaction (D14). `rows` and `fileRefusals` come from the mapping file.
 */
export async function readPlan(
    tx: Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw" | "finishGood" | "rawMaterial" | "supplierMaterial" | "unit">,
    mapping: { rows: readonly MappingRow[]; refusals: readonly MappingRefusal[] },
    prepared?: { overlay: PairOverlay; refusals: readonly MappingRefusal[] },
): Promise<Plan> {
    const month = await readCutoverMonth(tx);
    // The overlay is set before any SQL that reads a pair; the callers prepare it before the preconditions.
    const { overlay, refusals: overlayRefusals } = prepared ?? await prepareOverlay(tx, mapping.rows);
    const { snapshot, counts, stock_skipped_trash, history_deleted_attachments } = await loadSnapshot(tx, month, overlay);
    const { applied, refusals: semantic } = resolveMapping(mapping.rows.filter((row) => !isOverlayKind(row.kind)), snapshot);
    const refusals = [...mapping.refusals, ...overlayRefusals, ...semantic].sort((a, b) => a.line - b.line);
    const blockers = collectBlockers(snapshot, applied);
    const identity = buildIdentityMap(snapshot, { sku: applied.sku, status: applied.status });
    const planned: PlannedCounts = {
        ...counts,
        items: identity.items.length,
        items_fg: identity.items.filter((item) => item.type === "FG").length,
        items_rm: identity.items.filter((item) => item.type === "RM").length,
    };
    return { month, snapshot, applied, overlay, identity, refusals, blockers, planned, stock_skipped_trash, history_deleted_attachments };
}
