import { Prisma } from "@prisma/client";
import type { PurchaseSplitChargeModeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { chargeInputsFromRows, round2, type ChargeInput } from "../../internal/purchase-order.shared.js";

// The FIXED charge choices of Split A/B (transaction-control README BR28; flow.md → Split step 5). The request (T33) uses it to
// price PO B for the check of `MANUAL` terms; the approve (T34) uses it to write both charge lists. One function, so both agree.

type ChargeRow = Parameters<typeof chargeInputsFromRows>[0][number] & { id: string };

export type SplitChargePlan = {
    /** The charge inputs that stay on PO A, in the stored order. */
    forA: ChargeInput[];
    /** The charge inputs that PO B gets, in the stored order. */
    forB: ChargeInput[];
    /** The choice that put each `forB` entry on PO B, in the same order (`PERCENT` for a percent charge): the `split_mode` of the PO B history row. */
    modesB: Array<PurchaseSplitChargeModeDTO | "PERCENT">;
};

/**
 * BR28: a `PERCENT` charge goes to both POs and applies to the value of each. A `FIXED` charge follows its mode: `KEEP_ON_A`
 * (default, also for a charge with no choice) stays, `MOVE_TO_B` moves, `DIVIDE` gives PO B `round(amount × goods_B / (goods_A +
 * goods_B))` to the currency decimals and leaves the rest on PO A (AC38). The goods values are the values after the split.
 */
export const planSplitCharges = (
    rows: readonly ChargeRow[],
    modes: ReadonlyMap<string, PurchaseSplitChargeModeDTO>,
    goods: { a: Prisma.Decimal; b: Prisma.Decimal },
): SplitChargePlan => {
    const forA: ChargeInput[] = [];
    const forB: ChargeInput[] = [];
    const modesB: SplitChargePlan["modesB"] = [];
    const total = goods.a.plus(goods.b);
    for (const row of rows) {
        const [input] = chargeInputsFromRows([row]);
        if (input === undefined) continue;
        if (input.charge_type === "PERCENT") {
            forA.push(input);
            forB.push({ ...input });
            modesB.push("PERCENT");
            continue;
        }
        const mode = modes.get(row.id) ?? "KEEP_ON_A";
        if (mode === "KEEP_ON_A") {
            forA.push(input);
        } else if (mode === "MOVE_TO_B") {
            forB.push(input);
            modesB.push("MOVE_TO_B");
        } else {
            const share = total.isZero() ? new Prisma.Decimal(0) : round2(row.amount.mul(goods.b).div(total));
            if (!row.amount.minus(share).isZero()) forA.push({ ...input, fixed_amount: row.amount.minus(share).toNumber() });
            if (!share.isZero()) {
                forB.push({ ...input, fixed_amount: share.toNumber() });
                modesB.push("DIVIDE");
            }
        }
    }
    return { forA, forB, modesB };
};
