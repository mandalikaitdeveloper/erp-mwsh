import type { FGStatus, Prisma } from "@prisma/client";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { warehouseDestinationKind } from "../../../../lib/warehouse-destination.js";

// The destination select of the Tandai Tiba and Terima Fisik dialogs (BR12, BR13, BR14, AC29). It reads the Warehouse
// master without a Warehouse key: active STANDARD warehouses of type RAW_MATERIAL (kind RM) or FINISH_GOODS (kind FG).
// The list feeds one select, so a hard cap bounds the read and there is no paging. The caller checks access (route guards).
const DESTINATION_OPTION_LIMIT = 100;

export const listDestinationWarehouseOptions = async (
    db: Pick<Prisma.TransactionClient, "warehouse">,
): Promise<ResponsePurchaseTrackingDestinationWarehouseListDTO> => {
    const rows = await db.warehouse.findMany({
        where: { stock_role: "STANDARD", deleted_at: null, type: { hasSome: ["RAW_MATERIAL", "FINISH_GOODS"] } },
        select: { slug: true, name: true, type: true, stock_role: true, deleted_at: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: DESTINATION_OPTION_LIMIT,
    });
    return rows.flatMap((row) => {
        const kind = warehouseDestinationKind(row);
        return kind ? [{ slug: row.slug, name: row.name, kind }] : [];
    });
};

// BR13: a Kertas Tester pair is active when the FG is not deleted and its status is sellable. PENDING and
// DISCONTINUE are not active. The status set is a reading of FG_STATUS; the owner confirms it (BE-B-02).
const ACTIVE_PAIR_FG_STATUSES: readonly FGStatus[] = ["ACTIVE", "FAVOURITE", "NEW_LAUNCHING"];

export const isActivePairFg = (fg: { status: FGStatus; deleted_at: Date | null } | null): boolean =>
    fg !== null && fg.deleted_at === null && ACTIVE_PAIR_FG_STATUSES.includes(fg.status);
