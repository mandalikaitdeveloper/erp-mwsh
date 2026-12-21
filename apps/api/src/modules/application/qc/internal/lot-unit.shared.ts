import { Prisma } from "@prisma/client";
import { qcItemFields, qcItemLineSelect, type QCClient, type QcItemLine } from "./qc.shared.js";

// The sampling plan input of an item lot (BR16, S4-2b T12). The units are found by id on the PO line (`unit_id`) and its item
// (`items.unit_id`), never by the text snapshot. The Incoming detail, the plans of a chosen version, and the decision write use
// this one rule, so the plan that a reader sees and the plan that a decision checks read the same unit (sampling-standard BR7, BR12).

/** The unit text that passes the BR7 test of the sampling standard (`PCS`, case and outer spaces ignored). */
const isPcs = (name: string): boolean => name.trim().toUpperCase() === "PCS";

/** The unit and the quantity (decimal text) that `computeSamplingPlan` reads for one lot. */
export type LotPlanInput = { unit: string; quantity: string };

/**
 * BR16: a lot is planned when its line unit or its item unit is `PCS`. The plan quantity is the lot quantity when the line unit is
 * `PCS`, else the lot quantity × the frozen line factor (item unit `PCS`). A lot with neither unit `PCS` keeps its line unit, so the
 * plan answers "Tidak berlaku" with that unit. `quantity` is in the line unit.
 */
export const lotPlanInput = (line: QcItemLine, quantity: Prisma.Decimal.Value): LotPlanInput => {
    const fields = qcItemFields(line, 0);
    const lineQuantity = new Prisma.Decimal(quantity);
    if (isPcs(fields.unit.name)) return { unit: fields.unit.name, quantity: lineQuantity.toFixed(2) };
    if (isPcs(fields.item_unit.name)) {
        const converted = lineQuantity.mul(fields.item_unit_ratio.n).div(fields.item_unit_ratio.d);
        return { unit: fields.item_unit.name, quantity: converted.toFixed() };
    }
    return { unit: fields.unit.name, quantity: lineQuantity.toFixed(2) };
};

/**
 * The unit text that the sampling plan reads for the lots of one PO line (BR16, design → Revision R2): the line unit, or the item unit when
 * only that one is `PCS`. It is the unit of `lotPlanInput`, so a reader and a decision read the same one. A caller that also needs the
 * plan quantity calls `lotPlanInput`.
 */
export const effectiveLotUnit = (line: QcItemLine): string => lotPlanInput(line, 0).unit;

/** The unit of the plan of each given lot, by lot id: one statement for all lots (D09). A lot without a PO line has no entry. */
export async function readLotUnits(client: QCClient, lotIds: readonly string[]): Promise<Map<string, string>> {
    const lines = await readLotLines(client, lotIds);
    return new Map([...lines].map(([lotId, line]) => [lotId, effectiveLotUnit(line)]));
}

/**
 * The PO line of each given lot, by lot id: one statement for all lots (D09). The decision write reads it after the lot locks, in
 * its transaction, so a unit change that commits while the decision waits is seen (plan T15.11).
 */
export async function readLotLines(client: QCClient, lotIds: readonly string[]): Promise<Map<string, QcItemLine>> {
    if (lotIds.length === 0) return new Map();
    const lots = await client.qCLot.findMany({
        where: { id: { in: [...lotIds] } },
        select: { id: true, incoming_item: { select: { po_item: { select: qcItemLineSelect } } } },
    });
    return new Map(lots.flatMap((lot) => {
        const line = lot.incoming_item?.po_item;
        return line ? [[lot.id, line] as const] : [];
    }));
}
