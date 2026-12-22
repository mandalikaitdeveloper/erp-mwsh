import { BLOCKER_KIND_ORDER, type Blocker } from "./blockers.js";
import type { SkippedStock } from "./carried-stock.js";
import type { ControlTotal } from "./control-totals.js";
import type { MappingRefusal } from "./mapping-file.js";
import type { Refusal } from "./preconditions.js";
import type { DeletedAttachment } from "./snapshot-history.js";
import type { SourceCounts } from "./snapshot.js";
import type { ItemMapEntry } from "./stage.js";

export type PlannedCounts = SourceCounts & { items: number; items_fg: number; items_rm: number };

/** The run report. It holds counts, SKUs, and blocker texts only: no personal data (flow.md §2 step 6). */
export type RunReport = {
    mode: "DRY_RUN" | "APPLY";
    cutover_month: string | null;
    /** Null when a precondition refused the run before the source was read. */
    counts: PlannedCounts | null;
    refusals: Refusal[];
    mapping_refusals: MappingRefusal[];
    blockers: Blocker[];
    /** Carried balances of items in Trash that the script does not post (Q40): SKU, location, condition, quantity. */
    stock_skipped_trash?: SkippedStock[];
    /** Deleted attachments of legacy condition documents that the script does not copy (S12f, ASSUMPTION A7). */
    history_deleted_attachments?: DeletedAttachment[];
    /** Set by `--apply`: the control totals of every stage, source against target (BR13). */
    control_totals?: ControlTotal[];
    /** Set by `--apply`: the map of every old FG and RM id to its item (BR11). */
    item_map?: ItemMapEntry[];
};

export function formatPreconditionRefusals(refusals: readonly Refusal[]): string[] {
    return ["DITOLAK: prasyarat tidak terpenuhi, tidak ada yang ditulis.", ...refusals.map((refusal) => `  - ${refusal.message}`)];
}

export function formatMappingRefusals(refusals: readonly MappingRefusal[]): string[] {
    return ["DITOLAK: file mapping salah.", ...refusals.map((refusal) => `  - baris ${refusal.line}: ${refusal.reason}`)];
}

/** Every blocker, grouped by kind, so one run shows the whole work list. */
export function formatBlockers(blockers: readonly Blocker[]): string[] {
    const lines = [`BLOCKER: ${blockers.length} terbuka, tidak ada yang ditulis.`];
    for (const kind of BLOCKER_KIND_ORDER) {
        const group = blockers.filter((blocker) => blocker.kind === kind);
        if (group.length === 0) continue;
        lines.push(`[${kind}] ${group.length}`);
        for (const blocker of group) lines.push(`  - ${blocker.message}`);
    }
    return lines;
}

export function formatCounts(counts: PlannedCounts): string[] {
    return [
        `Sumber: FG ${counts.fg}, RM ${counts.rm} (berpasangan ${counts.rm_paired}), kategori unik ${counts.categories}`,
        `Rencana item: ${counts.items} (FG ${counts.items_fg}, RM ${counts.items_rm})`,
        `Baris sumber: supplier ${counts.supplier_rows}, resep ${counts.recipes} (${counts.recipe_lines} baris), issuance ${counts.issuance_rows}, saldo stok terakhir hingga bulan cutover ${counts.stock_rows}`,
    ];
}
