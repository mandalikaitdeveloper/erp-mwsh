import prisma from "../../config/prisma.js";

// Item master (plan N4, migrated in T3): the old FG/RM pair is one item, so "one unit for both sides of a
// pair" (old FG README P11) holds by construction. Fixtures that need a non-empty unit on an item with
// both roles give it this unit.
const PAIR_TEST_UNIT_SLUG = "test-pair-unit";

export async function pairTestUnitId(): Promise<number> {
    const unit = await prisma.unit.upsert({
        where: { slug: PAIR_TEST_UNIT_SLUG },
        update: {},
        create: { slug: PAIR_TEST_UNIT_SLUG, name: "Test Pair Unit" },
    });
    return unit.id;
}

/** Sets the pair test unit on an item (the id of an FG item, or of a dual-role item) and returns the unit id. */
export async function givePairUnit(itemId: string): Promise<number> {
    const unitId = await pairTestUnitId();
    await prisma.item.update({ where: { id: itemId }, data: { unit_id: unitId } });
    return unitId;
}
