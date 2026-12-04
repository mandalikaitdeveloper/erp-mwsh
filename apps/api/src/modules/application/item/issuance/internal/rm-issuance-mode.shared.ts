import type { Prisma, PrismaClient } from "@prisma/client";
import { ConflictError } from "../../../../../lib/errors.js";

// RM item issuance writes are open only while FG Forecast is inactive (BR3).
// A missing settings row counts as active (schema default). This module's own copy of the
// inventory RM Issuance gate: the item module imports no other feature (A02, A08).

export const RM_ISSUANCE_DISABLED = "RM_ISSUANCE_DISABLED";

export const assertRmIssuanceEnabledRow = (row: { fg_forecast_active: boolean } | null): void => {
    if (row?.fg_forecast_active === false) return;
    throw new ConflictError("RM Issuance nonaktif karena FG Forecast aktif", RM_ISSUANCE_DISABLED);
};

// Plain read, outside a transaction. Every RM Issuance request checks it first (mode priority).
// The locked read inside the write transaction gives the final decision.
export const assertRmIssuanceEnabledPlain = async (db: PrismaClient): Promise<void> => {
    assertRmIssuanceEnabledRow(await db.forecastSetting.findUnique({
        where: { id: 1 },
        select: { fg_forecast_active: true },
    }));
};

// Shared lock on the settings row until the transaction ends. A settings save waits for this write (D12, AB2).
export const assertRmIssuanceEnabled = async (tx: Prisma.TransactionClient): Promise<void> => {
    const rows = await tx.$queryRaw<Array<{ fg_forecast_active: boolean }>>`
        SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE
    `;
    assertRmIssuanceEnabledRow(rows[0] ?? null);
};
