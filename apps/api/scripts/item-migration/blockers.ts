import { ItemSkuSchema } from "@erp/shared/item/item.schema";
import { ITEM_MAX_SUPPLIERS } from "@erp/shared/item/item-supplier.schema";
import { buildIdentityMap, type IdentityMap, type ItemStatusValue, type LegacyFg, type LegacyRm, type PlannedItem } from "./identity-map.js";
import { itemDescription, rmWithoutBarcodeLabel } from "./item-label.js";
import { isOverlayKind, sanitizeEcho, splitLeadTime, type MappingRefusal, type MappingRow } from "./mapping-file.js";

export type SupplierRow = { rm_id: string; supplier_code: string; is_preferred: boolean; lead_time: number | null };
/** `item_suppliers_lead_time_check` and `_max_check`: NULL, or 1 to 36500. */
const leadTimeBreaksRule = (leadTime: number | null): boolean => leadTime !== null && (leadTime < 1 || leadTime > 36500);
/** Rows that `item_issuances`, `production_recipe_lines`, and the item ledger refuse (rehearsal T10). `qty` is plain digits. */
export type FractionalIssuance = { sku: string; channel_code: string; year: number; month: number; qty: string };
export type InvalidRecipeQuantity = { sku: string; component: string; quantity: string };
export type FractionalStock = { sku: string; location_id: string; stock_condition: string; qty: string };
export type RefusedStock = { sku: string; location_id: string; stock_condition: string };
export type IssuanceCollision = { sku: string; channel_code: string; year: number; month: number };
export type UnknownLocation = { sku: string; location_id: string; stock_condition: string };
/** Rows of one ADR 0029 table that land on one mirror unique key of the item (BR3, BR11). `key` holds the other key columns. */
export type KeyCollision = { table: string; sku: string; key: string };
/** `item_categories.name` and `item_categories.slug` are VarChar(100). Legacy RM category names can hold 255. */
export const ITEM_CATEGORY_NAME_MAX = 100;
export type LongCategoryName = { source: "FG" | "RM"; name: string; length: number };
/** S12f (data.md §9): two lines of one LEGACY opname or transfer (same condition) land on one item: an FG and its paired RM. */
export type HistoryLineCollision = { kind: "OPNAME" | "TRANSFER"; document_number: string; sku: string };
/** S12f: a paired RM quantity with decimals that becomes an FG quantity (a LEGACY opname line or a condition document). */
export type HistoryFractional = { kind: "OPNAME" | "TRANSFER" | "CONDITION"; document_number: string; sku: string; qty: string };
/** S12f: legacy history rows (count) at a location that is neither a Warehouse nor an outlet. */
export type HistoryUnknownLocation = { source: "MOVEMENT" | "SNAPSHOT" | "CONDITION_DOCUMENT"; location_id: string; rows: number };
/** S12f: a LEGACY transfer line of an unpaired RM in a condition other than GOOD (CHECK `stock_transfer_items_item_condition_check`). */
export type HistoryTransferCondition = { document_number: string; sku: string; stock_condition: string };
/** S12f: a legacy condition document that a CHECK of `item_stock_condition_documents` refuses (data.md §9, Q68). */
export type HistoryConditionDocumentCheck = { reason: "RM_UNPAIRED" | "OUTLET_DIRECTION"; document_number: string; sku: string };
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
    /** An issuance quantity that lands on an FG item and is not a whole number (CHECK `item_issuances_fg_whole_qty_check`). */
    issuance_fractional: FractionalIssuance[];
    /** A kept recipe line whose quantity breaks CHECK `production_recipe_lines_quantity_check`. */
    recipe_quantity_invalid: InvalidRecipeQuantity[];
    /** An FG item balance (own rows plus paired RM rows) that is not a whole number: the ledger refuses it (BR3 of the ledger). */
    stock_fractional: FractionalStock[];
    /** A nonzero balance at an outlet that is not an FG item in GOOD or RETURN: the ledger refuses it (BR76). */
    stock_refused: RefusedStock[];
    /** A legacy category name over 100 characters after trim: `item_categories.name` holds 100 (BR3). */
    category_names_too_long: LongCategoryName[];
    history_line_collisions: HistoryLineCollision[];
    history_qty_fractional: HistoryFractional[];
    history_location_unknown: HistoryUnknownLocation[];
    history_transfer_condition: HistoryTransferCondition[];
    history_condition_document_check: HistoryConditionDocumentCheck[];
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
    /** Key `leadTimeKey(item ref, supplier code)` → days, or null for no lead time. */
    lead_time: Map<string, number | null>;
};

export const emptyMapping = (): AppliedMapping => ({ sku: new Map(), status: new Map(), preferred: new Map(), drop: new Map(), lead_time: new Map() });
export const leadTimeKey = (itemRef: string, supplierCode: string): string => `${itemRef}|${supplierCode}`;

export type BlockerKind =
    | "SKU_COLLISION" | "SKU_MISSING" | "SKU_INVALID" | "FG_STATUS_PENDING"
    | "SUPPLIER_NO_PREFERRED" | "SUPPLIER_TOO_MANY" | "SUPPLIER_DUPLICATE" | "SUPPLIER_LEAD_TIME_INVALID"
    | "ISSUANCE_COLLISION" | "ISSUANCE_QTY_FRACTIONAL" | "STOCK_LOCATION_UNKNOWN" | "STOCK_QTY_FRACTIONAL" | "STOCK_CONDITION_REFUSED"
    | "KEY_COLLISION" | "ITEM_INCOMPLETE" | "RECIPE_QTY_INVALID" | "CATEGORY_NAME_TOO_LONG"
    | "HISTORY_LINE_COLLISION" | "HISTORY_QTY_FRACTIONAL" | "HISTORY_LOCATION_UNKNOWN" | "HISTORY_TRANSFER_CONDITION"
    | "HISTORY_CONDITION_DOCUMENT_CHECK";

export type Blocker = {
    kind: BlockerKind;
    message: string;
    /** Resolver keys: the mapping rows that can resolve this blocker. Empty: the user fixes the old data (Q20). */
    resolvers: string[];
};

export const BLOCKER_KIND_ORDER: readonly BlockerKind[] = [
    "SKU_COLLISION", "SKU_MISSING", "SKU_INVALID", "FG_STATUS_PENDING", "SUPPLIER_NO_PREFERRED", "SUPPLIER_TOO_MANY",
    "SUPPLIER_DUPLICATE", "SUPPLIER_LEAD_TIME_INVALID", "ISSUANCE_COLLISION", "ISSUANCE_QTY_FRACTIONAL", "STOCK_LOCATION_UNKNOWN",
    "STOCK_QTY_FRACTIONAL", "STOCK_CONDITION_REFUSED", "KEY_COLLISION", "ITEM_INCOMPLETE", "RECIPE_QTY_INVALID", "CATEGORY_NAME_TOO_LONG",
    "HISTORY_LINE_COLLISION", "HISTORY_QTY_FRACTIONAL", "HISTORY_LOCATION_UNKNOWN", "HISTORY_TRANSFER_CONDITION",
    "HISTORY_CONDITION_DOCUMENT_CHECK",
];

const HISTORY_SOURCE_LABEL = { MOVEMENT: "pergerakan stok", SNAPSHOT: "snapshot bulanan", CONDITION_DOCUMENT: "dokumen kondisi" } as const;
const DOCUMENT_KIND_LABEL = { OPNAME: "opname", TRANSFER: "transfer", CONDITION: "dokumen kondisi" } as const;

const skuResolver = (item: PlannedItem): string => `SKU|${item.type}|${item.source_id}`;
const statusResolver = (fgId: string): string => `STATUS|FG|${fgId}`;
const preferredResolver = (itemRef: string): string => `PREF|${itemRef}`;
const dropResolver = (itemRef: string): string => `DROP|${itemRef}`;
const leadTimeResolver = (itemRef: string, supplierCode: string): string => `LEAD|${leadTimeKey(itemRef, supplierCode)}`;
const labelOf = (item: PlannedItem): string => item.sku ?? rmWithoutBarcodeLabel(item.name, item.source_id);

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
        ...snapshot.issuance_fractional.map((row): Blocker => ({
            kind: "ISSUANCE_QTY_FRACTIONAL", resolvers: [],
            message: `Issuance item FG bukan bilangan bulat: ${row.sku} ${row.channel_code} ${row.year}-${String(row.month).padStart(2, "0")} jumlah ${row.qty} (perbaiki di sistem lama)`,
        })),
        ...snapshot.stock_fractional.map((row): Blocker => ({
            kind: "STOCK_QTY_FRACTIONAL", resolvers: [],
            message: `Saldo item FG bukan bilangan bulat: ${row.sku} ${row.location_id} ${row.stock_condition} jumlah ${row.qty} (perbaiki di sistem lama)`,
        })),
        ...snapshot.stock_refused.map((row): Blocker => ({
            kind: "STOCK_CONDITION_REFUSED", resolvers: [],
            message: `Outlet hanya menyimpan item FG kondisi Good dan Return: ${row.sku} ${row.location_id} ${row.stock_condition} (perbaiki di sistem lama)`,
        })),
        ...snapshot.recipe_quantity_invalid.map((row): Blocker => ({
            kind: "RECIPE_QTY_INVALID", resolvers: [],
            message: `Jumlah resep di luar batas: ${row.sku} komponen ${row.component} jumlah ${row.quantity} (perbaiki di sistem lama)`,
        })),
        ...snapshot.key_collisions.map((row): Blocker => ({
            kind: "KEY_COLLISION", resolvers: [],
            message: `Bentrok kunci unik setelah peta item: ${row.table} ${row.sku} (${row.key}) (perbaiki di sistem lama)`,
        })),
        ...snapshot.category_names_too_long.map((row): Blocker => ({
            kind: "CATEGORY_NAME_TOO_LONG", resolvers: [],
            message: `Nama kategori ${row.source} ${row.length} karakter, batas ${ITEM_CATEGORY_NAME_MAX}: "${sanitizeEcho(row.name.slice(0, 40))}…" (perbaiki di sistem lama)`,
        })),
        ...snapshot.incomplete_items.map((row): Blocker => ({
            kind: "ITEM_INCOMPLETE", resolvers: [],
            message: `${itemDescription(row.type, row.label)} belum lengkap untuk menjadi item: tanpa ${row.missing.join(", ")}`,
        })),
        ...snapshot.history_line_collisions.map((row): Blocker => ({
            kind: "HISTORY_LINE_COLLISION", resolvers: [],
            message: `Dua baris ${DOCUMENT_KIND_LABEL[row.kind]} ${sanitizeEcho(row.document_number)} menjadi satu item ${sanitizeEcho(row.sku)} (FG dan RM pasangannya), skrip tidak menjumlahkan (perbaiki di sistem lama)`,
        })),
        ...snapshot.history_qty_fractional.map((row): Blocker => ({
            kind: "HISTORY_QTY_FRACTIONAL", resolvers: [],
            message: `Jumlah RM pasangan di ${DOCUMENT_KIND_LABEL[row.kind]} ${sanitizeEcho(row.document_number)} item ${sanitizeEcho(row.sku)} bukan bilangan bulat: ${row.qty} (item FG butuh bilangan bulat; perbaiki di sistem lama)`,
        })),
        ...snapshot.history_location_unknown.map((row): Blocker => ({
            kind: "HISTORY_LOCATION_UNKNOWN", resolvers: [],
            message: `Riwayat ${HISTORY_SOURCE_LABEL[row.source]} di lokasi yang bukan Warehouse atau outlet: ${sanitizeEcho(row.location_id)} (${row.rows} baris; perbaiki di sistem lama)`,
        })),
        ...snapshot.history_transfer_condition.map((row): Blocker => ({
            kind: "HISTORY_TRANSFER_CONDITION", resolvers: [],
            message: `Baris transfer ${sanitizeEcho(row.document_number)} item RM ${sanitizeEcho(row.sku)} berkondisi ${row.stock_condition}: item RM hanya boleh GOOD (perbaiki di sistem lama)`,
        })),
        ...snapshot.history_condition_document_check.map((row): Blocker => ({
            kind: "HISTORY_CONDITION_DOCUMENT_CHECK", resolvers: [],
            message: row.reason === "RM_UNPAIRED"
                ? `Dokumen kondisi ${sanitizeEcho(row.document_number)} memakai item RM ${sanitizeEcho(row.sku)} tanpa pasangan FG: dokumen kondisi item hanya untuk item FG (perbaiki di sistem lama)`
                : `Dokumen kondisi ${sanitizeEcho(row.document_number)} item ${sanitizeEcho(row.sku)} di outlet bukan arah yang diizinkan (GOOD ke RETURN atau kebalikannya) (perbaiki di sistem lama)`,
        })),
    ];
    return blockers.sort((a, b) => BLOCKER_KIND_ORDER.indexOf(a.kind) - BLOCKER_KIND_ORDER.indexOf(b.kind) || a.message.localeCompare(b.message));
}

function skuBlockers(items: readonly PlannedItem[]): Blocker[] {
    const blockers: Blocker[] = [];
    const bySku = new Map<string, PlannedItem[]>();
    for (const item of items) {
        if (item.sku === null) {
            blockers.push({ kind: "SKU_MISSING", resolvers: [skuResolver(item)], message: labelOf(item) });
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
        for (const row of kept) {
            if (leadTimeBreaksRule(row.lead_time) && !applied.lead_time.has(leadTimeKey(item.ref, row.supplier_code))) {
                blockers.push({
                    kind: "SUPPLIER_LEAD_TIME_INVALID", resolvers: [leadTimeResolver(item.ref, row.supplier_code)],
                    message: `Lead time supplier tidak valid: ${label} supplier ${row.supplier_code} (${row.lead_time} hari, harus kosong atau 1 sampai 36500)`,
                });
            }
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
    const givenKey = new Map<string, number>();

    // PAIR, UNIT, and OTHERS rows are checked and applied before the snapshot is read (`pair-overlay.ts`).
    for (const row of rows) {
        if (isOverlayKind(row.kind)) continue;
        const reason = checkRow(row);
        if (reason !== null) refusals.push({ line: row.line, reason: sanitizeEcho(reason) });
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
        if (row.kind === "LEAD_TIME") {
            const lead = splitLeadTime(row.value);
            if (!lead) return "VALUE LEAD_TIME tidak valid";
            if (!open.has(leadTimeResolver(item.ref, lead.supplier_code))) return notBlocker;
            const collision = claimEffectiveKey(`LEAD_TIME|${leadTimeKey(item.ref, lead.supplier_code)}`, row.line);
            if (collision !== null) return collision;
            applied.lead_time.set(leadTimeKey(item.ref, lead.supplier_code), lead.days);
            return null;
        }
        const resolver = row.kind === "DROP_SUPPLIER" ? dropResolver(item.ref) : preferredResolver(item.ref);
        if (!open.has(resolver)) return notBlocker;
        if (!supplierCodes.get(item.ref)?.has(row.value)) return `Supplier ${row.value} bukan supplier item ini`;
        const collision = claimEffectiveKey(row.kind === "DROP_SUPPLIER" ? `DROP|${item.ref}|${row.value}` : `PREF|${item.ref}`, row.line);
        if (collision !== null) return collision;
        if (row.kind === "PREFERRED_SUPPLIER") applied.preferred.set(item.ref, row.value);
        else applied.drop.set(item.ref, new Set([...(applied.drop.get(item.ref) ?? []), row.value]));
        return null;
    }

    /**
     * A paired RM and its FG map to one item, so a row per source can set one effective key twice (item, kind, supplier).
     * The first row keeps the key; a later row is refused with the line of the first (CODE review r1, s2-F1).
     */
    function claimEffectiveKey(key: string, line: number): string | null {
        const earlier = givenKey.get(key);
        if (earlier !== undefined) return `Bentrok dengan baris ${earlier}: FG dan RM pasangannya adalah satu item, satu nilai per kunci`;
        givenKey.set(key, line);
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
export function sourceLookup<F extends { id: string; code: string }, R extends { id: string; barcode: string | null }>(
    snapshot: { fgs: readonly F[]; rms: readonly R[] },
): (type: "FG" | "RM", code: string) => ({ kind: "FG"; fg: F } | { kind: "RM"; rm: R }) | null {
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
