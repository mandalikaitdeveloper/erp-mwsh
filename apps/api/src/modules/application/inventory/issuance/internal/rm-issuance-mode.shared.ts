import type { Prisma } from "@prisma/client";
import { ConflictError } from "../../../../../lib/errors.js";

// RM Issuance writes are open only while FG Forecast is inactive (BR2, BR3).
// A missing settings row counts as active (BR5, schema default).

export const RM_ISSUANCE_DISABLED = "RM_ISSUANCE_DISABLED";

export const assertRmIssuanceEnabledRow = (row: { fg_forecast_active: boolean } | null): void => {
    if (row?.fg_forecast_active === false) return;
    throw new ConflictError("RM Issuance nonaktif karena FG Forecast aktif", RM_ISSUANCE_DISABLED);
};

// Shared lock on the settings row until the transaction ends. A settings save waits for this write (D12, AB2).
export const assertRmIssuanceEnabled = async (tx: Prisma.TransactionClient): Promise<void> => {
    const rows = await tx.$queryRaw<Array<{ fg_forecast_active: boolean }>>`
        SELECT fg_forecast_active FROM forecast_settings WHERE id = 1 FOR SHARE
    `;
    assertRmIssuanceEnabledRow(rows[0] ?? null);
};
