import type { Prisma } from "@prisma/client";
import {
    FORECAST_LEAD_TIME_DEFAULT,
    FORECAST_SAFETY_PERCENTAGE_DEFAULT,
    FORECAST_Z_VALUE_DEFAULT,
} from "@erp/shared/item/item.schema";

// The item row create core (N6). `item.service.ts` writes one row through `itemCreateData`; Prodev writes many FG item rows
// through `createFgItems`. Both read the same column mapping. Neither writes an activity log: the controller logs after the
// commit (`item/fg/fg.controller.ts:88`). The caller owns the transaction and the locks (D14).

/** The columns of one item row that the create writes. The master rows (category, unit, size) are resolved by the caller. */
export type ItemCreateRow = Pick<
    Prisma.ItemUncheckedCreateInput,
    "sku" | "type" | "name" | "category_id" | "unit_id" | "unit_conversion_id" | "description" | "plan_purchase" | "special_test_required" | "size_id" | "gender" | "min_stock" | "is_others"
> & { status?: Prisma.ItemUncheckedCreateInput["status"] };

/** The column mapping of one item create: the status default is ACTIVE, the actor is `updated_by`. */
export const itemCreateData = (row: ItemCreateRow, actorEmail: string): Prisma.ItemCreateManyInput => ({
    ...row,
    status: row.status ?? "ACTIVE",
    description: row.description ?? null,
    updated_by: actorEmail,
});

/** The forecast parameters of one new FG item. A missing value takes the default of the item create (AC19b). */
export type FgForecastParams = Partial<
    Pick<
        Prisma.FinishGoodForecastParamUncheckedCreateInput,
        "z_value" | "lead_time" | "safety_percentage" | "reference_distribution_percentage" | "distribution_percentage" | "forecast_group_id" | "forecast_role"
    >
>;

export type FgItemCreateRow = { item: Omit<ItemCreateRow, "type">; forecast?: FgForecastParams };

export type CreatedFgItem = { id: string; sku: string };

/**
 * Creates many FG items and their forecast parameter rows in 2 statements, whatever the row count (D09). A taken SKU raises
 * the unique error of `items_sku_key`; the caller maps it as the single create does (D13).
 * Returns the created ids in the order of `rows`.
 */
export async function createFgItems(
    tx: Prisma.TransactionClient,
    rows: FgItemCreateRow[],
    actorEmail: string,
): Promise<CreatedFgItem[]> {
    if (rows.length === 0) return [];
    const created = await tx.item.createManyAndReturn({
        data: rows.map(({ item }) => itemCreateData({ ...item, type: "FG" }, actorEmail)),
        select: { id: true, sku: true },
    });
    const idBySku = new Map(created.map((row) => [row.sku, row.id]));
    const ordered = rows.map(({ item }): CreatedFgItem => {
        const id = idBySku.get(item.sku);
        if (!id) throw new Error(`The FG item ${item.sku} was not created`);
        return { id, sku: item.sku };
    });
    await tx.finishGoodForecastParam.createMany({
        data: rows.map(({ forecast }, index) => ({
            item_id: ordered[index]!.id,
            item_type: "FG" as const,
            z_value: forecast?.z_value ?? FORECAST_Z_VALUE_DEFAULT,
            lead_time: forecast?.lead_time ?? FORECAST_LEAD_TIME_DEFAULT,
            safety_percentage: forecast?.safety_percentage ?? FORECAST_SAFETY_PERCENTAGE_DEFAULT,
            reference_distribution_percentage: forecast?.reference_distribution_percentage,
            distribution_percentage: forecast?.distribution_percentage,
            forecast_group_id: forecast?.forecast_group_id,
            forecast_role: forecast?.forecast_role,
        })),
    });
    return ordered;
}
