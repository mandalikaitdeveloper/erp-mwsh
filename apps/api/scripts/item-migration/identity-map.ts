export type FgStatusValue = "PENDING" | "ACTIVE" | "FAVOURITE" | "DISCONTINUE" | "NEW_LAUNCHING";
export type ItemStatusValue = "ACTIVE" | "NEW_LAUNCHING" | "DISCONTINUE";
export type ItemTypeValue = "FG" | "RM";

export type LegacyFg = { id: string; code: string; name: string; status: FgStatusValue; deleted_at: Date | null };
export type LegacyRm = { id: string; barcode: string | null; name: string; paired_fg_id: string | null; deleted_at: Date | null };

/** One item the script will create. `ref` names its source: `FG:<fg id>` or `RM:<unpaired rm id>`. */
export type PlannedItem = {
    ref: string;
    type: ItemTypeValue;
    source_id: string;
    /** FG code or RM barcode as stored; null for an RM without a barcode. */
    source_code: string | null;
    name: string;
    /** The SKU after the mapping file; null when an RM has no barcode and no mapping row. */
    sku: string | null;
    /** The item status after BR4 and the mapping file; null while an FG is PENDING. */
    status: ItemStatusValue | null;
    deleted_at: Date | null;
};

export type IdentityOverrides = {
    /** Key `FG:<fg id>` or `RM:<rm id>` → the SKU of the mapping file. */
    sku: ReadonlyMap<string, string>;
    /** Key fg id → the status of the mapping file. */
    status: ReadonlyMap<string, ItemStatusValue>;
};

export type IdentityMap = {
    items: PlannedItem[];
    itemOfFg: (fgId: string) => PlannedItem;
    itemOfRm: (rmId: string) => PlannedItem;
};

// BR4: FAVOURITE → ACTIVE; PENDING has no map and is a blocker until a mapping row sets it.
const FG_STATUS_MAP: Record<Exclude<FgStatusValue, "PENDING">, ItemStatusValue> = {
    ACTIVE: "ACTIVE",
    NEW_LAUNCHING: "NEW_LAUNCHING",
    DISCONTINUE: "DISCONTINUE",
    FAVOURITE: "ACTIVE",
};

/**
 * Builds the identity map of data.md §1 from plain data: one item per FG and per unpaired RM; a paired RM maps
 * to the item of its FG (BR2, D4). Pure: it reads and writes nothing.
 */
export function buildIdentityMap(source: { fgs: readonly LegacyFg[]; rms: readonly LegacyRm[] }, overrides: IdentityOverrides): IdentityMap {
    const items: PlannedItem[] = [];
    const byFg = new Map<string, PlannedItem>();
    const byRm = new Map<string, PlannedItem>();

    for (const fg of source.fgs) {
        const item: PlannedItem = {
            ref: `FG:${fg.id}`, type: "FG", source_id: fg.id, source_code: fg.code, name: fg.name,
            sku: overrides.sku.get(`FG:${fg.id}`) ?? fg.code.trim(),
            status: fg.status === "PENDING" ? (overrides.status.get(fg.id) ?? null) : FG_STATUS_MAP[fg.status],
            deleted_at: fg.deleted_at,
        };
        items.push(item);
        byFg.set(fg.id, item);
    }
    for (const rm of source.rms) {
        if (rm.paired_fg_id !== null) continue;
        const barcode = rm.barcode?.trim() ?? "";
        const item: PlannedItem = {
            ref: `RM:${rm.id}`, type: "RM", source_id: rm.id, source_code: rm.barcode, name: rm.name,
            sku: overrides.sku.get(`RM:${rm.id}`) ?? (barcode === "" ? null : barcode),
            status: "ACTIVE",
            deleted_at: rm.deleted_at,
        };
        items.push(item);
        byRm.set(rm.id, item);
    }
    for (const rm of source.rms) {
        if (rm.paired_fg_id === null) continue;
        const target = byFg.get(rm.paired_fg_id);
        if (!target) throw new Error(`RM ${rm.id} is paired to FG ${rm.paired_fg_id}, which does not exist`);
        byRm.set(rm.id, target);
    }

    return {
        items,
        itemOfFg: (fgId) => {
            const item = byFg.get(fgId);
            if (!item) throw new Error(`Unknown FG ${fgId}`);
            return item;
        },
        itemOfRm: (rmId) => {
            const item = byRm.get(rmId);
            if (!item) throw new Error(`Unknown RM ${rmId}`);
            return item;
        },
    };
}
