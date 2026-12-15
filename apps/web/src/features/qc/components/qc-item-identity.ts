type LegacyRm = { name: string; code: string | null; uom: string | null };
type ItemRow = {
  rm?: (LegacyRm & { slug?: string }) | undefined;
  item?: { sku: string; name: string } | undefined;
  unit?: { name: string } | undefined;
};

/**
 * Transition guard (plan S4-2b N12): the lock made `rm` optional on QC and receipt rows (BR29), so a screen that still
 * reads `row.rm.name` goes through this helper. An old row keeps its `rm`; an item row gives its SKU, name, and line
 * unit. T25–T29 rewrite those screens on the item fields and remove the helper.
 */
export function qcItemIdentity(row: ItemRow): LegacyRm {
  if (row.rm) return { name: row.rm.name, code: row.rm.code, uom: row.rm.uom };
  return { name: row.item?.name ?? "", code: row.item?.sku ?? null, uom: row.unit?.name ?? null };
}
