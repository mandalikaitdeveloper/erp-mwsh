import prisma from "../../config/prisma.js";

// The FG/RM pair trigger (fg_rm_pair_invariant, FG README P11) needs one non-empty unit on both
// sides of a pair. Fixtures that pair an FG and an RM give both this unit.
const PAIR_TEST_UNIT_SLUG = "test-pair-unit";

export async function pairTestUnitId(): Promise<number> {
    const unit = await prisma.unit.upsert({
        where: { slug: PAIR_TEST_UNIT_SLUG },
        update: {},
        create: { slug: PAIR_TEST_UNIT_SLUG, name: "Test Pair Unit" },
    });
    return unit.id;
}

/** Sets the pair test unit on an FG that is about to get a paired RM, and returns the unit id for the RM. */
export async function givePairUnit(fgId: string): Promise<number> {
    const unitId = await pairTestUnitId();
    await prisma.finishGood.update({ where: { id: fgId }, data: { unit_id: unitId } });
    return unitId;
}
