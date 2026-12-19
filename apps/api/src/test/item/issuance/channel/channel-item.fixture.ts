import prisma from "../../../../config/prisma.js";

// Items for the channel delete tests: an issuance of an item restricts its channel (Restrict FK `item_issuances.channel_id`).
// The SKU carries the prefix, so `cleanupChannelItems` removes only its own rows. Call it before the channel cleanup.
const REF_SLUG = "ch-item-ref";
const SIZE = 9951;

export async function createChannelItem(sku: string, type: "FG" | "RM"): Promise<{ id: string; type: "FG" | "RM" }> {
    const [category, unit, size] = await Promise.all([
        prisma.itemCategory.upsert({ where: { slug: REF_SLUG }, update: {}, create: { slug: REF_SLUG, name: "CH ITEM REF" } }),
        prisma.unit.upsert({ where: { slug: REF_SLUG }, update: {}, create: { slug: REF_SLUG, name: "CH ITEM REF UNIT" } }),
        prisma.finishGoodSize.upsert({ where: { size: SIZE }, update: {}, create: { size: SIZE } }),
    ]);
    const base = { sku, name: `Channel test ${sku}`, category_id: category.id, unit_id: unit.id, updated_by: "channel-test@test.local" };
    const row = type === "FG"
        ? await prisma.item.create({ data: { ...base, type, size_id: size.id, gender: "WOMEN" }, select: { id: true } })
        : await prisma.item.create({ data: { ...base, type }, select: { id: true } });
    return { id: row.id, type };
}

export async function cleanupChannelItems(prefix: string): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: prefix } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: prefix } } });
}
