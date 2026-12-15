import type { Prisma, QCDestinationKind, WarehouseStockRole, WarehouseType } from "@prisma/client";

type DestinationWarehouse = { type: WarehouseType[]; stock_role: WarehouseStockRole; deleted_at: Date | null };

/**
 * Stock kind a document posts at this warehouse. A STANDARD warehouse with RAW_MATERIAL is RM,
 * even when it is also FINISH_GOODS; one with FINISH_GOODS only is FG. A QC or deleted warehouse
 * is not a destination. Which items may go to an FG warehouse is the rule of the caller (A08).
 */
export const warehouseDestinationKind = (warehouse: DestinationWarehouse): QCDestinationKind | null => {
    if (warehouse.deleted_at !== null || warehouse.stock_role !== "STANDARD") return null;
    if (warehouse.type.includes("RAW_MATERIAL")) return "RM";
    if (warehouse.type.includes("FINISH_GOODS")) return "FG";
    return null;
};

/** Stock kind of a main Warehouse mark (supply BR9, po-qc-items BR13): RAW_MATERIAL is RM, FINISH_GOODS is FG. */
export const mainWarehouseDestinationKind = (mainKind: WarehouseType): QCDestinationKind =>
    mainKind === "RAW_MATERIAL" ? "RM" : "FG";

export type MainWarehouse = {
    id: string;
    slug: string;
    name: string;
    type: WarehouseType[];
    stock_role: WarehouseStockRole;
    deleted_at: Date | null;
    main_kind: WarehouseType | null;
};

type MainWarehouseClient = Pick<Prisma.TransactionClient, "$queryRaw" | "warehouse">;

/**
 * Reads the live holder of one main mark (supply flow.md, Cross-module readers). Without `lock` it is a plain read.
 * With `lock: "share"` the row is read `FOR SHARE`, so a move of the mark (`FOR UPDATE`) waits for the caller, or the
 * caller waits for the move. An empty result is read once more: a move that committed during the wait drops the old
 * row, and the first snapshot does not hold the new row. It returns null when the second read is empty too.
 */
export const findMainWarehouse = async (
    db: MainWarehouseClient,
    kind: WarehouseType,
    options: { lock?: "share" } = {},
): Promise<MainWarehouse | null> => {
    if (options.lock !== "share") {
        return db.warehouse.findFirst({
            where: { main_kind: kind, deleted_at: null },
            select: { id: true, slug: true, name: true, type: true, stock_role: true, deleted_at: true, main_kind: true },
        });
    }
    const read = () => db.$queryRaw<MainWarehouse[]>`
        SELECT id, slug, name, type, stock_role, deleted_at, main_kind
        FROM warehouses
        WHERE main_kind = ${kind}::"WarehouseType" AND deleted_at IS NULL
        FOR SHARE
    `;
    const first = await read();
    if (first.length > 0) return first[0] ?? null;
    const second = await read();
    return second[0] ?? null;
};
