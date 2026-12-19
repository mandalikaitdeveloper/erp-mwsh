import type { MappingRow, MappingSourceType } from "../item-migration/mapping-file.js";
import type { PairedRm } from "./export-data.js";

/**
 * What the compare step reads from the mapping file (read only; the parser and the semantics belong to the script,
 * `item-migration/mapping-file.ts`). A SKU row renames one source: an FG by its code, an RM by its barcode, or an RM by
 * `id:<uuid>` (an RM without a barcode). The key holds the source type, so an FG and an RM with one code do not mix (Q2).
 */
export type SkuMapping = ReadonlyMap<string, string>;

export const skuMappingKey = (type: MappingSourceType, code: string): string => `${type}:${code}`;

/**
 * The side B SKU of a side A row. A row without a source type, as in an export made before Q2, is not renamed.
 * An RM row joins its barcode row first, then its `id:` row, as the script looks a source up.
 */
export function renameSku(mapping: SkuMapping | undefined, sku: string, type: unknown, id: unknown): string {
    if (mapping === undefined || (type !== "FG" && type !== "RM")) return sku;
    const byCode = sku === "" ? undefined : mapping.get(skuMappingKey(type, sku));
    if (byCode !== undefined) return byCode;
    if (type === "RM" && typeof id === "string" && id !== "") return mapping.get(skuMappingKey("RM", `id:${id}`)) ?? sku;
    return sku;
}

/** Key of one supplier row of one item: side B SKU and supplier code. */
export const supplierRowKey = (sku: string, supplierCode: string): string => JSON.stringify([sku, supplierCode]);

/**
 * Values that the mapping file sets on purpose (ID7), keyed by the side B SKU of the source:
 * `status` (FG, PENDING to the value), `lead_time` (days, or null for `-`), `preferred` and `drop` (supplier rows).
 */
export type MappingValues = {
    status: ReadonlyMap<string, string>;
    leadTime: ReadonlyMap<string, string | null>;
    preferred: ReadonlySet<string>;
    drop: ReadonlySet<string>;
    /** Side B SKUs of the FGs that a PAIR row joins to an RM (Q42). The paired set of the gate is these plus the pairs of the side A export. */
    pairedFgSkus: ReadonlySet<string>;
};

export type BuiltMapping = { skuMapping: SkuMapping; values: MappingValues };

/** Splits a LEAD_TIME value `<supplier code>:<days|->`. The parser already refused another shape. */
function splitLead(value: string): { supplier: string; days: string | null } {
    const at = value.lastIndexOf(":");
    const days = value.slice(at + 1).trim();
    return { supplier: value.slice(0, at).trim(), days: days === "-" ? null : days };
}

/**
 * Builds the SKU map and the intended values from parsed mapping rows. A refused file never reaches this step.
 * `pairedRms` (side A export) resolve a row of a paired RM to its FG item: the script applies such a row to the FG item,
 * and side A reports the rows of a paired RM as rows of the FG SKU (ID7, q2-F2).
 * A PAIR row (Q42) is a pair that the old data does not hold yet: the script reads it as `paired_fg_id`, so the gate reads it
 * as a pair too. The RM rows of side A take the FG SKU, and the other rows of that RM apply to the FG item, like a legacy paired RM.
 * UNIT and OTHERS rows need no rename: they change a unit and an Others flag, never a SKU, and a row of those kinds names a source
 * that a PAIR row or a legacy pair already holds.
 */
export function buildMapping(rows: readonly MappingRow[], pairedRms: readonly PairedRm[] = []): BuiltMapping {
    const skuMapping = new Map<string, string>();
    for (const row of rows) if (row.kind === "SKU") skuMapping.set(skuMappingKey(row.source_type, row.source_code), row.value);

    const pairedFgByRm = new Map<string, string>();
    for (const rm of pairedRms) {
        pairedFgByRm.set(`id:${rm.rm_id}`, rm.fg_sku);
        if (rm.barcode !== null && rm.barcode !== "") pairedFgByRm.set(rm.barcode, rm.fg_sku);
    }
    // PAIR rows: SOURCE_CODE is the RM barcode or `id:<uuid>`, VALUE the FG code (the same code as the barcode, data.md §3).
    const pairRows = rows.filter((row) => row.kind === "PAIR");
    for (const row of pairRows) pairedFgByRm.set(row.source_code, row.value);
    const fgSkuOf = (fgCode: string): string => skuMapping.get(skuMappingKey("FG", fgCode)) ?? fgCode;
    for (const row of pairRows) skuMapping.set(skuMappingKey("RM", row.source_code), fgSkuOf(row.value));

    // The item of a source after the SKU rows. A paired RM source is its FG item (renamed by the FG row, if any).
    // An RM `id:` source without a SKU row has no known side B SKU.
    const skuOf = (row: MappingRow): string | null => {
        if (row.source_type === "RM") {
            const fgSku = pairedFgByRm.get(row.source_code);
            if (fgSku !== undefined) return skuMapping.get(skuMappingKey("FG", fgSku)) ?? fgSku;
        }
        return skuMapping.get(skuMappingKey(row.source_type, row.source_code)) ?? (row.source_code.startsWith("id:") ? null : row.source_code);
    };

    const status = new Map<string, string>();
    const leadTime = new Map<string, string | null>();
    const preferred = new Set<string>();
    const drop = new Set<string>();
    const pairedFgSkus = new Set(pairRows.map((row) => fgSkuOf(row.value)));
    for (const row of rows) {
        const sku = skuOf(row);
        if (sku === null) continue;
        if (row.kind === "STATUS") status.set(sku, row.value);
        else if (row.kind === "LEAD_TIME") {
            const lead = splitLead(row.value);
            leadTime.set(supplierRowKey(sku, lead.supplier), lead.days);
        } else if (row.kind === "PREFERRED_SUPPLIER") preferred.add(supplierRowKey(sku, row.value));
        else if (row.kind === "DROP_SUPPLIER") drop.add(supplierRowKey(sku, row.value));
    }
    return { skuMapping, values: { status, leadTime, preferred, drop, pairedFgSkus } };
}
