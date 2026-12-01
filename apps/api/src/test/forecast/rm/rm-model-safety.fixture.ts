import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";

const NOV = { month: 11, year: 2026 };
const LATER_MONTHS = [
    { month: 12, year: 2026, final: 90 },
    { month: 1, year: 2027, final: 95 },
    { month: 2, year: 2027, final: 95 },
];
const monthDate = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));

/** Seeds AC1 RM R or the AC19 a control RM S under the caller's cleanup prefixes. */
export async function seedRmModelSafety(
    { rmPrefix, fgPrefix, actor }: { rmPrefix: string; fgPrefix: string; actor: string },
    rawMaterial: "R" | "S",
) {
    const isAc1 = rawMaterial === "R";
    const rmCode = `${rmPrefix}MS-${rawMaterial}`;
    const fgCode = `${fgPrefix}${rmCode}`;
    const novDate = monthDate(NOV.month, NOV.year);
    const rm = await prisma.rawMaterial.create({
        data: { barcode: rmCode, slug: rmCode.toLowerCase(), name: `RM model safety ${rmCode}`, is_others: false, updated_by: actor },
    });
    const fg = await prisma.finishGood.create({
        data: { code: fgCode, slug: fgCode.toLowerCase(), name: `FG model safety ${rmCode}`, status: "ACTIVE", is_others: false, updated_by: actor },
    });
    await prisma.fGRecipe.create({ data: { fg_id: fg.id, updated_by: actor } });
    await prisma.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rm.id, quantity: new Prisma.Decimal(2), use_size_calc: false } });
    await prisma.forecast.create({
        data: {
            fg_id: fg.id, ...NOV, base_forecast: new Prisma.Decimal(200), final_forecast: new Prisma.Decimal(isAc1 ? 300 : 250),
            additional_ratio: new Prisma.Decimal(10), model_used: "LINEAR_REGRESSION", is_actionable: true, status: "DRAFT",
            forecast_for: novDate, generated_in: novDate,
        },
    });
    if (isAc1) {
        await prisma.forecast.createMany({
            data: LATER_MONTHS.map(({ month, year, final }) => ({
                fg_id: fg.id, month, year, base_forecast: new Prisma.Decimal(final), final_forecast: new Prisma.Decimal(final),
                model_used: "LINEAR_REGRESSION", status: "DRAFT", forecast_for: monthDate(month, year), generated_in: novDate,
            })),
        });
        await prisma.fGSafetyStock.create({
            data: {
                fg_id: fg.id, ...NOV, mean_absolute_error: 0, z_value_used: 1.65,
                safety_stock_quantity: new Prisma.Decimal(70), safety_stock_ratio: new Prisma.Decimal(35), additional_ratio: new Prisma.Decimal(5),
            },
        });
    }
    await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: `${rmPrefix}LOC`, period_month: novDate, qty: isAc1 ? 1000 : 0 } });
    return rm;
}
