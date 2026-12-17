import type { MappingRow, MappingSourceType } from "../item-migration/mapping-file.js";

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
};

export type BuiltMapping = { skuMapping: SkuMapping; values: MappingValues };

/** Splits a LEAD_TIME value `<supplier code>:<days|->`. The parser already refused another shape. */
function splitLead(value: string): { supplier: string; days: string | null } {
    const at = value.lastIndexOf(":");
    const days = value.slice(at + 1).trim();
    return { supplier: value.slice(0, at).trim(), days: days === "-" ? null : days };
}

/** Builds the SKU map and the intended values from parsed mapping rows. A refused file never reaches this step. */
export function buildMapping(rows: readonly MappingRow[]): BuiltMapping {
    const skuMapping = new Map<string, string>();
    for (const row of rows) if (row.kind === "SKU") skuMapping.set(skuMappingKey(row.source_type, row.source_code), row.value);

    // The item of a source after the SKU rows. An RM `id:` source without a SKU row has no known side B SKU.
    const skuOf = (row: MappingRow): string | null => skuMapping.get(skuMappingKey(row.source_type, row.source_code)) ?? (row.source_code.startsWith("id:") ? null : row.source_code);

    const status = new Map<string, string>();
    const leadTime = new Map<string, string | null>();
    const preferred = new Set<string>();
    const drop = new Set<string>();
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
    return { skuMapping, values: { status, leadTime, preferred, drop } };
}
