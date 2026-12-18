import prisma from "../../config/prisma.js";

// An RM item for the supplier tests: the live link of a supplier is an `item_suppliers` row (S12b; the old
// supplier-material table is frozen). The SKU carries the prefix, so a prefix cleanup removes only its own rows.
const REF_SLUG = "sup-item-ref";

export async function createSupplierRmItem(sku: string): Promise<{ id: string }> {
  const [category, unit] = await Promise.all([
    prisma.itemCategory.upsert({ where: { slug: REF_SLUG }, update: {}, create: { slug: REF_SLUG, name: "SUP ITEM REF" } }),
    prisma.unit.upsert({ where: { slug: REF_SLUG }, update: {}, create: { slug: REF_SLUG, name: "SUP ITEM REF UNIT" } }),
  ]);
  return prisma.item.create({
    data: { sku, type: "RM", name: `Supplier test ${sku}`, category_id: category.id, unit_id: unit.id, updated_by: "supplier-test@test.local" },
    select: { id: true },
  });
}

/** Deletes the item links and the items of the prefix. Call it before the supplier cleanup (Restrict FK). */
export async function cleanupSupplierRmItems(prefix: string): Promise<void> {
  await prisma.itemSupplier.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
  await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
}
