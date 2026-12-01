import prisma from "../../../config/prisma.js";

// Test helpers of the item issuance mode gate. Held-lock helpers come from the RM Issuance fixture.
export { hold, lockWaiters, waitUntil } from "../../inventory/issuance/rm/rm-issuance.fixture.js";

// Upsert, not update: a test may delete the singleton row to test the missing-row rule (BR3).
// The file that calls it saves the row first and restores it after (L361).
export const setFgForecastActive = (active: boolean) =>
    prisma.forecastSetting.upsert({
        where: { id: 1 },
        create: { id: 1, fg_forecast_active: active },
        update: { fg_forecast_active: active },
    });
