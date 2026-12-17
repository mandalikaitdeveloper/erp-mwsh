import { ItemSkuSchema } from "@erp/shared/item/item.schema";
import { ITEM_MAX_SUPPLIERS } from "@erp/shared/item/item-supplier.schema";
import { buildIdentityMap, type IdentityMap, type ItemStatusValue, type LegacyFg, type LegacyRm, type PlannedItem } from "./identity-map.js";
import type { MappingRefusal, MappingRow } from "./mapping-file.js";

export type SupplierRow = { rm_id: string; supplier_code: string; is_preferred: boolean };
export type IssuanceCollision = { sku: string; channel_code: string; year: number; month: number };
export type UnknownLocation = { sku: string; location_id: string; stock_condition: string };
/** Rows of one ADR 0029 table that land on one mirror unique key of the item (BR3, BR11). `key` holds the other key columns. */
export type KeyCollision = { table: string; sku: string; key: string };
/** An FG or unpaired RM that lacks a column `items` needs (NOT NULL columns, CHECK `items_type_fields_check`). */
export type IncompleteItem = { type: "FG" | "RM"; label: string; missing: string[] };

/** The legacy rows the blocker rules need (the database reads of `snapshot.ts` fill it). */
export type LegacySnapshot = {
    fgs: LegacyFg[];
    rms: LegacyRm[];
    supplier_rows: SupplierRow[];
    /** FG and paired RM rows that land on one `item_issuances` key (Q20). */
    issuance_collisions: IssuanceCollision[];
    /** Nonzero stock rows at a location that is neither a Warehouse nor an outlet (data.md §2). */
    unknown_locations: UnknownLocation[];
    key_collisions: KeyCollision[];
    incomplete_items: IncompleteItem[];
};

/** The valid rows of the mapping file, keyed by the source they change. */
export type AppliedMapping = {
    /** Key `FG:<fg id>` or `RM:<rm id>`. */
    sku: Map<string, string>;
    /** Key fg id. */
    status: Map<string, ItemStatusValue>;
    /** Key item ref → supplier code. */
    preferred: Map<string, string>;
    /** Key item ref → supplier codes to drop. */
    drop: Map<string, Set<string>>;
};

export const emptyMapping = (): AppliedMapping => ({ sku: new Map(), status: new Map(), preferred: new Map(), drop: new Map() });

export type BlockerKind =
    | "SKU_COLLISION" | "SKU_MISSING" | "SKU_INVALID" | "FG_STATUS_PENDING"
    | "SUPPLIER_NO_PREFERRED" | "SUPPLIER_TOO_MANY" | "SUPPLIER_DUPLICATE"
    | "ISSUANCE_COLLISION" | "STOCK_LOCATION_UNKNOWN" | "KEY_COLLISION" | "ITEM_INCOMPLETE";

export type Blocker = {
    kind: BlockerKind;
    message: string;
    /** Resolver keys: the mapping rows that can resolve this blocker. Empty: the user fixes the old data (Q20). */
    resolvers: string[];
};

export const BLOCKER_KIND_ORDER: readonly BlockerKind[] = [
    "SKU_COLLISION", "SKU_MISSING", "SKU_INVALID", "FG_STATUS_PENDING", "SUPPLIER_NO_PREFERRED", "SUPPLIER_TOO_MANY",
    "SUPPLIER_DUPLICATE", "ISSUANCE_COLLISION", "STOCK_LOCATION_UNKNOWN", "KEY_COLLISION", "ITEM_INCOMPLETE",
];

const skuResolver = (item: PlannedItem): string => `SKU|${item.type}|${item.source_id}`;
const statusResolver = (fgId: string): string => `STATUS|FG|${fgId}`;
const preferredResolver = (itemRef: string): string => `PREF|${itemRef}`;
const dropResolver = (itemRef: string): string => `DROP|${itemRef}`;
const labelOf = (item: PlannedItem): string => item.sku ?? item.source_code ?? `id:${item.source_id}`;

/**
 * Every open blocker of BR3 and BR4 for the given mapping, in one list (the dry run prints all of them).
 * Pure: it takes plain data. An empty mapping lists the blockers that the mapping file may resolve.
 */
export function collectBlockers(snapshot: LegacySnapshot, applied: AppliedMapping): Blocker[] {
    const identity = buildIdentityMap(snapshot, { sku: applied.sku, status: applied.status });
    const blockers: Blocker[] = [
        ...skuBlockers(identity.items),
        ...statusBlockers(identity.items),
        ...supplierBlockers(snapshot.supplier_rows, identity, applied),
        ...snapshot.issuance_collisions.map((row): Blocker => ({
            kind: "ISSUANCE_COLLISION", resolvers: [],
            message: `Issuance FG dan RM pasangannya bentrok: ${row.sku} ${row.channel_code} ${row.year}-${String(row.month).padStart(2, "0")} (perbaiki di sistem lama)`,
        })),
        ...snapshot.unknown_locations.map((row): Blocker => ({
            kind: "STOCK_LOCATION_UNKNOWN", resolvers: [],
            message: `Lokasi stok bukan Warehouse atau outlet: ${row.sku} ${row.location_id} ${row.stock_condition}`,
        })),
        ...snapshot.key_collisions.map((row): Blocker => ({
            kind: "KEY_COLLISION", resolvers: [],
            message: `Bentrok kunci unik setelah peta item: ${row.table} ${row.sku} (${row.key}) (perbaiki di sistem lama)`,
        })),
        ...snapshot.incomplete_items.map((row): Blocker => ({
            kind: "ITEM_INCOMPLETE", resolvers: [],
            message: `${row.type} ${row.label} belum lengkap untuk menjadi item: tanpa ${row.missing.join(", ")}`,
        })),
    ];
    return blockers.sort((a, b) => BLOCKER_KIND_ORDER.indexOf(a.kind) - BLOCKER_KIND_ORDER.indexOf(b.kind) || a.message.localeCompare(b.message));
}

function skuBlockers(items: readonly PlannedItem[]): Blocker[] {
    const blockers: Blocker[] = [];
    const bySku = new Map<string, PlannedItem[]>();
    for (const item of items) {
        if (item.sku === null) {
            blockers.push({ kind: "SKU_MISSING", resolvers: [skuResolver(item)], message: `RM tanpa barcode: ${item.name} (id:${item.source_id})` });
            continue;
        }
        const parsed = ItemSkuSchema.safeParse(item.sku);
        if (!parsed.success) {
            blockers.push({
                kind: "SKU_INVALID", resolvers: [skuResolver(item)],
                message: `SKU tidak valid untuk ${item.type} ${labelOf(item)}: ${parsed.error.issues[0]?.message ?? "tidak lolos aturan SKU"}`,
            });
            continue;
        }
        bySku.set(parsed.data, [...(bySku.get(parsed.data) ?? []), item]);
    }
    for (const [sku, members] of bySku) {
        if (members.length < 2) continue;
        const types = [...members].sort((a, b) => a.type.localeCompare(b.type)).map((member) => member.type);
        blockers.push({ kind: "SKU_COLLISION", resolvers: members.map(skuResolver), message: `SKU ${sku} dipakai ${types.join(" dan ")}` });
    }
    return blockers;
}

function statusBlockers(items: readonly PlannedItem[]): Blocker[] {
    return items
        .filter((item) => item.type === "FG" && item.status === null)
        .map((item): Blocker => ({ kind: "FG_STATUS_PENDING", resolvers: [statusResolver(item.source_id)], message: `FG berstatus PENDING: ${labelOf(item)}` }));
}

/** The supplier rows of every item, a paired RM counted for its FG item (BR2). */
export function supplierRowsByItem(rows: readonly SupplierRow[], identity: IdentityMap): Map<string, { item: PlannedItem; rows: SupplierRow[] }> {
    const byItem = new Map<string, { item: PlannedItem; rows: SupplierRow[] }>();
    for (const row of rows) {
        const item = identity.itemOfRm(row.rm_id);
        const entry = byItem.get(item.ref) ?? { item, rows: [] };
        entry.rows.push(row);
        byItem.set(item.ref, entry);
    }
    return byItem;
}

function supplierBlockers(rows: readonly SupplierRow[], identity: IdentityMap, applied: AppliedMapping): Blocker[] {
    const blockers: Blocker[] = [];
    for (const { item, rows: itemRows } of supplierRowsByItem(rows, identity).values()) {
        const label = labelOf(item);
        const counts = new Map<string, number>();
        for (const row of itemRows) counts.set(row.supplier_code, (counts.get(row.supplier_code) ?? 0) + 1);
        for (const [code, count] of counts) {
            if (count > 1) blockers.push({ kind: "SUPPLIER_DUPLICATE", resolvers: [], message: `Supplier ${code} muncul ${count} kali pada item ${label}` });
        }
        const dropped = applied.drop.get(item.ref) ?? new Set<string>();
        const kept = itemRows.filter((row) => !dropped.has(row.supplier_code));
        if (kept.length > ITEM_MAX_SUPPLIERS) {
            blockers.push({
                kind: "SUPPLIER_TOO_MANY", resolvers: [dropResolver(item.ref)],
                message: `Lebih dari ${ITEM_MAX_SUPPLIERS} supplier: ${label} (${kept.length} supplier)`,
            });
        }
        const chosen = applied.preferred.get(item.ref);
        const hasPreferred = kept.some((row) => row.is_preferred || row.supplier_code === chosen);
        if (kept.length > 0 && !hasPreferred) {
            blockers.push({ kind: "SUPPLIER_NO_PREFERRED", resolvers: [preferredResolver(item.ref)], message: `Supplier utama belum dipilih: ${label}` });
        }
    }
    return blockers;
}

/**
 * Checks each mapping row against the blockers of the data (data.md §3): a row must resolve one open blocker,
 * and its value must hold the item rules. A refused row names its line. Valid rows stay applied.
 */
export function resolveMapping(rows: readonly MappingRow[], snapshot: LegacySnapshot): { applied: AppliedMapping; refusals: MappingRefusal[] } {
    const base = buildIdentityMap(snapshot, { sku: new Map(), status: new Map() });
    const open = new Set(collectBlockers(snapshot, emptyMapping()).flatMap((blocker) => blocker.resolvers));
    const supplierCodes = new Map<string, Set<string>>();
    for (const [ref, entry] of supplierRowsByItem(snapshot.supplier_rows, base)) {
        supplierCodes.set(ref, new Set(entry.rows.map((row) => row.supplier_code)));
    }
    const sourceOf = sourceLookup(snapshot);
    const applied = emptyMapping();
    const refusals: MappingRefusal[] = [];
    const givenSku = new Map<string, number>();

    for (const row of rows) {
        const reason = checkRow(row);
        if (reason !== null) refusals.push({ line: row.line, reason });
    }
    return { applied, refusals };

    function checkRow(row: MappingRow): string | null {
        const source = sourceOf(row.source_type, row.source_code);
        if (!source) return `Sumber ${row.source_type} ${row.source_code} tidak ditemukan`;
        const notBlocker = "Baris ini tidak menyelesaikan satu blocker yang terbuka";
        if (row.kind === "STATUS") {
            if (source.kind !== "FG" || !open.has(statusResolver(source.fg.id))) return notBlocker;
            applied.status.set(source.fg.id, row.value as ItemStatusValue);
            return null;
        }
        if (row.kind === "SKU") return checkSku(row, source);
        const item = source.kind === "FG" ? base.itemOfFg(source.fg.id) : base.itemOfRm(source.rm.id);
        const resolver = row.kind === "DROP_SUPPLIER" ? dropResolver(item.ref) : preferredResolver(item.ref);
        if (!open.has(resolver)) return notBlocker;
        if (!supplierCodes.get(item.ref)?.has(row.value)) return `Supplier ${row.value} bukan supplier item ini`;
        if (row.kind === "PREFERRED_SUPPLIER") applied.preferred.set(item.ref, row.value);
        else applied.drop.set(item.ref, new Set([...(applied.drop.get(item.ref) ?? []), row.value]));
        return null;
    }

    function checkSku(row: MappingRow, source: Source): string | null {
        const sourceKey = source.kind === "FG" ? `FG:${source.fg.id}` : `RM:${source.rm.id}`;
        const item = source.kind === "FG" ? base.itemOfFg(source.fg.id) : base.items.find((candidate) => candidate.ref === sourceKey);
        if (!item || !open.has(skuResolver(item))) return "Baris ini tidak menyelesaikan satu blocker yang terbuka";
        const parsed = ItemSkuSchema.safeParse(row.value);
        if (!parsed.success) return `SKU tidak valid: ${parsed.error.issues[0]?.message ?? "tidak lolos aturan SKU"}`;
        const sku = parsed.data;
        if (base.items.some((other) => other.ref !== item.ref && other.sku === sku)) return `SKU ${sku} sudah dipakai item lain`;
        const earlier = givenSku.get(sku);
        if (earlier !== undefined) return `SKU ${sku} sudah diberikan di baris lain (baris ${earlier})`;
        givenSku.set(sku, row.line);
        applied.sku.set(sourceKey, sku);
        return null;
    }
}

type Source = { kind: "FG"; fg: LegacyFg } | { kind: "RM"; rm: LegacyRm };

/** FG by code; RM by barcode, or by `id:<uuid>` for an RM without a barcode. */
function sourceLookup(snapshot: LegacySnapshot): (type: "FG" | "RM", code: string) => Source | null {
    const fgByCode = new Map(snapshot.fgs.map((fg) => [fg.code.trim(), fg] as const));
    const rmByBarcode = new Map(snapshot.rms.filter((rm) => (rm.barcode?.trim() ?? "") !== "").map((rm) => [rm.barcode!.trim(), rm] as const));
    const rmById = new Map(snapshot.rms.map((rm) => [rm.id, rm] as const));
    return (type, code) => {
        if (type === "FG") {
            const fg = fgByCode.get(code);
            return fg ? { kind: "FG", fg } : null;
        }
        const rm = rmByBarcode.get(code) ?? (code.startsWith("id:") ? rmById.get(code.slice(3)) : undefined);
        return rm ? { kind: "RM", rm } : null;
    };
}
