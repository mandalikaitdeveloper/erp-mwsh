import { Prisma } from "@prisma/client";
import type { BomLine } from "../../../../../lib/planning/recipe-bom.utils.js";

/** Sum of the recipe lines: quantity, times the FG size when `use_size_calc`. No line gives 0. */
export const recipeLineMultiplier = (lines: BomLine[], size: number | null): Prisma.Decimal =>
    lines.reduce(
        (total, line) => total.add(new Prisma.Decimal(line.quantity).mul(line.use_size_calc ? size ?? 0 : 1)),
        new Prisma.Decimal(0),
    );

/**
 * The line of an item on itself (flow.md#rm-planning, anchor BR7 and BR14): an item with both roles
 * sells itself, so its own demand and a Kertas Tester member's demand use line multiplier 1 and no
 * size calculation. There is no stored recipe line for it (IM14).
 */
export const OWN_DEMAND_LINE: BomLine = { quantity: "1", use_size_calc: false };
