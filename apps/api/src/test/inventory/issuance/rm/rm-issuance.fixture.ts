import type { Prisma } from "@prisma/client";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../../config/prisma.js";

// Shared RM Issuance test helpers: the FG Forecast switch, closed periods, seeded RM, and held-lock races.
// A holder keeps its locks until its release() runs (T07, AB2, AB3).

export const setFgForecastActive = (active: boolean) =>
    prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: active } });

// Offset 0 is the latest closed period (the month before the current Jakarta month).
export const period = (offsetMonths: number) => {
    const latest = latestClosedPeriod();
    const index = latest.year * 12 + latest.month - 1 + offsetMonths;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

export type Holder = { release: () => Promise<void> };

// Runs `step` in a transaction that keeps its locks until `release` runs.
export async function hold(step: (tx: Prisma.TransactionClient) => Promise<unknown>): Promise<Holder> {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    let taken!: () => void;
    const lockTaken = new Promise<void>((resolve) => { taken = resolve; });
    const holder = prisma.$transaction(async (tx) => {
        await step(tx);
        taken();
        await released;
    }, { timeout: 20_000 });
    await Promise.race([lockTaken, holder]);
    return { release: async () => { release(); await holder; } };
}

export async function lockWaiters(): Promise<number> {
    const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
        SELECT COUNT(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    return row?.waiting ?? 0;
}

export async function waitUntil(done: () => Promise<boolean>, attempts = 250): Promise<void> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (await done()) return;
        await Bun.sleep(20);
    }
    throw new Error("race setup timed out");
}

// Creates `count` regular RM (is_others = false) with barcodes `${barcodePrefix}-${index}`.
// Returns the RM ids in index order.
export async function seedRegularRms(options: {
    slugPrefix: string;
    barcodePrefix: string;
    unitSlug: string;
    actorEmail: string;
    count: number;
}): Promise<string[]> {
    const unit = await prisma.unit.upsert({
        where: { slug: options.unitSlug }, update: {}, create: { slug: options.unitSlug, name: "KG" },
    });
    const barcodes = Array.from({ length: options.count }, (_, index) => `${options.barcodePrefix}-${index}`);
    await prisma.rawMaterial.createMany({
        data: barcodes.map((barcode, index) => ({
            slug: `${options.slugPrefix}-${index}`,
            barcode,
            name: `${options.slugPrefix} ${index}`,
            is_others: false,
            unit_id: unit.id,
            updated_by: options.actorEmail,
        })),
    });
    const created = await prisma.rawMaterial.findMany({
        where: { barcode: { in: barcodes } },
        select: { id: true, barcode: true },
    });
    const idByBarcode = new Map(created.map((row) => [row.barcode, row.id]));
    return barcodes.map((barcode) => {
        const id = idByBarcode.get(barcode);
        if (!id) throw new Error(`seed RM missing for barcode ${barcode}`);
        return id;
    });
}
