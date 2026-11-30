import type { ForecastSetting } from "@prisma/client";
import prisma from "../../../config/prisma.js";

// The forecast settings row is a singleton (id 1). It outlives a test file, so a file that changes it
// saves the row before its tests and restores it after them (T06). Null means the row did not exist.
export type ForecastSettingSnapshot = ForecastSetting | null;

export const snapshotForecastSetting = (): Promise<ForecastSettingSnapshot> =>
    prisma.forecastSetting.findUnique({ where: { id: 1 } });

// Writes every column of the snapshot back. A null snapshot deletes the row.
export async function restoreForecastSetting(snapshot: ForecastSettingSnapshot): Promise<void> {
    if (snapshot === null) {
        await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
        return;
    }
    await prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: snapshot,
        update: snapshot,
    });
}
