import { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { bomDecimalToNumber, type BomLine } from "../../../../../lib/planning/recipe-bom.utils.js";
import { loadOpeningFgStock } from "../../internal/forecast.stock.shared.js";
import { BOM_ELIGIBLE_FG_STATUSES } from "../../recipe/recipe-bom.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

/** The paired FG of an RM where paired-fg-stock PS1 applies. */
export type PairedFgStockPair = { fgId: string; fgCode: string };

/** FG contribution in RM units: opening FG stock × the paired line multiplier (PS3). */
export type RmPlanningSourcePairedStock = { fgCode: string; fgStock: number };

/**
 * PS1, PS2 (plan N2): one query for the page. The paired FG is live, `ACTIVE` or `FAVOURITE`, and has the
 * setting on; an anchor group item (valid group or not) ignores the setting.
 */
export const loadPairedFgStockPairs = async (
    db: Pick<ForecastRmReadDb, "rawMaterial">,
    rmIds: string[],
): Promise<Map<string, PairedFgStockPair>> => {
    if (rmIds.length === 0) return new Map();
    const rows = await db.rawMaterial.findMany({
        where: {
            id: { in: rmIds },
            deleted_at: null,
            anchor_group_item: { is: null },
            paired_fg: {
                is: { deleted_at: null, status: { in: [...BOM_ELIGIBLE_FG_STATUSES] }, count_fg_stock_in_rm_planning: true },
            },
        },
        select: { id: true, paired_fg: { select: { id: true, code: true } } },
    });
    return new Map(rows.flatMap((row) => (row.paired_fg ? [[row.id, { fgId: row.paired_fg.id, fgCode: row.paired_fg.code }] as const] : [])));
};

/** Sum of the recipe lines: quantity, times the FG size when `use_size_calc`. No line gives 0 (PS3, anchor BR8). */
export const recipeLineMultiplier = (lines: BomLine[], size: number | null): Prisma.Decimal =>
    lines.reduce(
        (total, line) => total.add(new Prisma.Decimal(line.quantity).mul(line.use_size_calc ? size ?? 0 : 1)),
        new Prisma.Decimal(0),
    );

/** PS3 (plan N2): one opening FG stock read for every pair of the page. */
export const loadPairedFgStock = async (
    db: Pick<ForecastRmReadDb, "$queryRaw">,
    pairs: ReadonlyMap<string, PairedFgStockPair>,
    period: { month: number; year: number },
    lineMultiplier: (rmId: string, fgId: string) => Prisma.Decimal,
): Promise<Map<string, RmPlanningSourcePairedStock>> => {
    const fgIds = [...new Set([...pairs.values()].map((pair) => pair.fgId))];
    const stockByFg = await loadOpeningFgStock(db, fgIds, period.month, period.year);
    return new Map([...pairs].map(([rmId, pair]) => [rmId, {
        fgCode: pair.fgCode,
        fgStock: bomDecimalToNumber(new Prisma.Decimal(stockByFg.get(pair.fgId) ?? 0).mul(lineMultiplier(rmId, pair.fgId))),
    }]));
};

/** Plan N3: the planning stock is RM stock + FG contribution; the parts stay apart for display (PS7). */
export const pairedPlanningStock = (
    rmStock: number,
    paired: RmPlanningSourcePairedStock | undefined,
): { stock: number; paired_fg_stock?: NonNullable<ResponseForecastRmDTO["paired_fg_stock"]> } =>
    paired
        ? {
              stock: new Prisma.Decimal(rmStock).add(paired.fgStock).toNumber(),
              paired_fg_stock: { fg_code: paired.fgCode, rm_stock: rmStock, fg_stock: paired.fgStock },
          }
        : { stock: rmStock };
