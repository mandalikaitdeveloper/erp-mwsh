import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SAFETY_STOCK_Z_BY_LEVEL } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import prisma from "../../config/prisma.js";
import { calculateSafetyStock, ownedWeeks } from "../../lib/outlet-safety-stock.js";

// Real Outlet Sales files for the Forecast tests of percentage-settings (README, common data of AC4–AC9: Toko 120).
// Toko = ROUND(sample SD of the weekly totals × Z80) of one outlet. These weekly totals give 120:
// 4 weeks [247, 0, 247, 0] → SD 142.60 × 0.84162 = 120.02; 5 weeks [260, 0, 260, 0, 260] → SD 142.41 × 0.84162 = 119.86.
const TOKO_120_WEEKLY: Readonly<Record<number, readonly number[]>> = { 4: [247, 0, 247, 0], 5: [260, 0, 260, 0, 260] };
const DAY_MS = 86_400_000;

export const TOKO_120 = 120;

export type OutletSalesMonth = {
    year: number;
    month: number;
    /** Weekly totals of the weeks that the month owns; omitted = the Toko 120 pattern. */
    weekly?: readonly number[];
};

export type OutletSalesFixture = {
    /** Writes the Outlet Sales rows of these FG codes into every month of the fixture. */
    addProducts: (codes: string[]) => Promise<void>;
    restore: () => Promise<void>;
};

const isoDate = (time: number): string => new Date(time).toISOString().slice(0, 10);

/** Weekly totals of the Toko 120 pattern for the weeks of a month. */
export const toko120Weekly = (year: number, month: number): readonly number[] => {
    const weekly = TOKO_120_WEEKLY[ownedWeeks(year, month).length];
    if (!weekly) throw new Error(`No Toko 120 pattern for ${year}-${month}`);
    const z = SAFETY_STOCK_Z_BY_LEVEL[80];
    if (z === undefined || calculateSafetyStock(weekly, z).safety_stock !== TOKO_120) throw new Error("The Toko 120 pattern does not give 120");
    return weekly;
};

/**
 * Points OUTLET_JSON_STORAGE_DIR at a temp directory and creates one valid outlet.
 * Each quantity sits on the Thursday of its week, so a row never falls into a neighbor file.
 */
export async function useOutletSales(options: { outletCode: string; months: OutletSalesMonth[] }): Promise<OutletSalesFixture> {
    const root = await mkdtemp(join(tmpdir(), "forecast-outlet-sales-"));
    const previousRoot = process.env.OUTLET_JSON_STORAGE_DIR;
    const slug = options.outletCode.toLowerCase();
    await mkdir(join(root, "sales"));
    await prisma.outlet.create({ data: { code: options.outletCode, slug, name: `Outlet ${options.outletCode}` } });
    process.env.OUTLET_JSON_STORAGE_DIR = root;
    const codes = new Set<string>();

    const write = async (): Promise<void> => {
        for (const entry of options.months) {
            const weeks = ownedWeeks(entry.year, entry.month);
            const weekly = entry.weekly ?? toko120Weekly(entry.year, entry.month);
            if (weekly.length !== weeks.length) throw new Error(`${entry.year}-${entry.month} owns ${weeks.length} weeks`);
            const rows = [...codes].flatMap((productCode) => weeks.flatMap((week, index) => {
                const quantity = weekly[index] ?? 0;
                return quantity > 0 ? [{ outlet_code: options.outletCode, product_code: productCode, date: isoDate(Date.parse(week.start) + 3 * DAY_MS), quantity }] : [];
            }));
            if (rows.length === 0) continue;
            await writeFile(join(root, "sales", `${entry.year}-${String(entry.month).padStart(2, "0")}.json`), JSON.stringify(rows));
        }
    };

    return {
        addProducts: async (added) => {
            for (const code of added) codes.add(code);
            await write();
        },
        restore: async () => {
            if (previousRoot === undefined) delete process.env.OUTLET_JSON_STORAGE_DIR;
            else process.env.OUTLET_JSON_STORAGE_DIR = previousRoot;
            await prisma.outlet.deleteMany({ where: { code: options.outletCode } });
            await rm(root, { recursive: true, force: true });
        },
    };
}
