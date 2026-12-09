import type { Prisma, StockCondition } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryStockConditionDTO, ResponseStockConditionDTO } from "./stock-condition.schema.js";

const documentInclude = {
    movements: { orderBy: { id: "asc" }, select: { stock_condition: true, type: true, qty: true, qty_before: true, qty_after: true } },
    reversal_of: { select: { slug: true, document_number: true } },
    reversed_by: { select: { slug: true, document_number: true } },
} satisfies Prisma.StockConditionDocumentInclude;
type DocumentRow = Prisma.StockConditionDocumentGetPayload<{ include: typeof documentInclude }>;
type ItemIdentity = { slug: string; code: string | null; name: string };

// FG rows never hold HOLD (database CHECK); the guard narrows the type for the FG projection.
function fgCondition(condition: StockCondition): "GOOD" | "REJECT" {
    if (condition === "HOLD") throw new Error("FG stock condition document holds HOLD");
    // The old tables refuse RETURN (database CHECK stock_condition_documents_no_return_check, migration 20261205100100).
    if (condition === "RETURN") throw new Error("FG stock condition document holds RETURN");
    return condition;
}

// The old tables refuse RETURN (database CHECK stock_condition_documents_no_return_check, migration 20261205100100).
function rmCondition(condition: StockCondition): "GOOD" | "HOLD" | "REJECT" {
    if (condition === "RETURN") throw new Error("RM stock condition document holds RETURN");
    return condition;
}

const balanceOf = (row: DocumentRow, condition: StockCondition) => {
    const movement = row.movements.find((m) => m.stock_condition === condition);
    return { before: Number(movement?.qty_before ?? 0), after: Number(movement?.qty_after ?? 0) };
};

// Inventory-only projection (contract §6): no price and no PO document reference.
async function toResponses(rows: DocumentRow[]): Promise<ResponseStockConditionDTO[]> {
    const idsOf = (predicate: (row: DocumentRow) => boolean, pick: (row: DocumentRow) => string) => [...new Set(rows.filter(predicate).map(pick))];
    const [rms, fgs, warehouses, outlets] = await Promise.all([
        prisma.rawMaterial.findMany({ where: { id: { in: idsOf((r) => r.entity_type === "RM", (r) => r.entity_id) } }, select: { id: true, slug: true, barcode: true, name: true } }),
        prisma.finishGood.findMany({ where: { id: { in: idsOf((r) => r.entity_type === "FG", (r) => r.entity_id) } }, select: { id: true, slug: true, code: true, name: true } }),
        prisma.warehouse.findMany({ where: { id: { in: idsOf((r) => r.location_type === "WAREHOUSE", (r) => r.location_id) } }, select: { id: true, slug: true, name: true } }),
        prisma.outlet.findMany({ where: { id: { in: idsOf((r) => r.location_type === "OUTLET", (r) => r.location_id) } }, select: { id: true, slug: true, name: true } }),
    ]);
    const items = new Map<string, ItemIdentity>([
        ...rms.map((rm): [string, ItemIdentity] => [rm.id, { slug: rm.slug, code: rm.barcode, name: rm.name }]),
        ...fgs.map((fg): [string, ItemIdentity] => [fg.id, { slug: fg.slug, code: fg.code, name: fg.name }]),
    ]);
    const locations = new Map([...warehouses, ...outlets].map((location) => [location.id, location]));

    return rows.map((row): ResponseStockConditionDTO => {
        const location = locations.get(row.location_id);
        const fields = {
            slug: row.slug,
            document_number: row.document_number,
            version: row.version,
            status: row.status,
            operation: row.operation,
            item: items.get(row.entity_id) ?? { slug: "", code: null, name: "" },
            location: { type: row.location_type, slug: location?.slug ?? "", name: location?.name ?? "" },
            occurred_on: row.occurred_on.toISOString().slice(0, 10),
            reason: row.reason,
            notes: row.notes,
            posting_group_id: row.posting_group_id,
            reversal_of: row.reversal_of,
            reversed_by: row.reversed_by,
            created_by: row.created_by,
            created_at: row.created_at,
            qty: Number(row.qty),
            balances: { from: balanceOf(row, row.from_condition), to: balanceOf(row, row.to_condition) },
        };
        const movements = row.movements.map((m) => ({
            type: m.type, qty: Number(m.qty), qty_before: Number(m.qty_before), qty_after: Number(m.qty_after), stock_condition: m.stock_condition,
        }));
        if (row.entity_type === "RM") {
            return {
                ...fields,
                entity_type: "RM",
                from_condition: rmCondition(row.from_condition),
                to_condition: rmCondition(row.to_condition),
                movements: movements.map((m) => ({ ...m, stock_condition: rmCondition(m.stock_condition) })),
            };
        }
        return {
            ...fields,
            entity_type: "FG",
            from_condition: fgCondition(row.from_condition),
            to_condition: fgCondition(row.to_condition),
            movements: movements.map((m) => ({ ...m, stock_condition: fgCondition(m.stock_condition) })),
        };
    });
}

export const list = async (
    query: QueryStockConditionDTO,
): Promise<PaginatedResponse<ResponseStockConditionDTO, QueryStockConditionDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const and: Prisma.StockConditionDocumentWhereInput[] = [];
    if (query.entity_type) and.push({ entity_type: query.entity_type });
    if (query.status) and.push({ status: query.status });
    if (query.operation) and.push({ operation: query.operation });
    if (query.location_type) and.push({ location_type: query.location_type });
    if (query.date_from || query.date_to) {
        and.push({ occurred_on: {
            ...(query.date_from && { gte: new Date(`${query.date_from}T00:00:00.000Z`) }),
            ...(query.date_to && { lte: new Date(`${query.date_to}T00:00:00.000Z`) }),
        } });
    }
    if (query.location_slug) {
        const [warehouse, outlet] = await Promise.all([
            query.location_type === "OUTLET" ? null : prisma.warehouse.findFirst({ where: { slug: query.location_slug }, select: { id: true } }),
            query.location_type === "WAREHOUSE" ? null : prisma.outlet.findFirst({ where: { slug: query.location_slug }, select: { id: true } }),
        ]);
        and.push({ location_id: { in: [warehouse?.id, outlet?.id].filter((id): id is string => id !== undefined) } });
    }
    if (query.item_slug) {
        const [rm, fg] = await Promise.all([
            prisma.rawMaterial.findFirst({ where: { slug: query.item_slug }, select: { id: true } }),
            prisma.finishGood.findFirst({ where: { slug: query.item_slug }, select: { id: true } }),
        ]);
        and.push({ OR: [
            ...(rm ? [{ entity_type: "RM" as const, entity_id: rm.id }] : []),
            ...(fg ? [{ entity_type: "FG" as const, entity_id: fg.id }] : []),
            { entity_id: "" },
        ] });
    }
    if (query.search) and.push({ document_number: { startsWith: query.search.toUpperCase() } });

    const where: Prisma.StockConditionDocumentWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
        prisma.stockConditionDocument.findMany({
            where, include: documentInclude, skip, take,
            orderBy: [{ [query.sortBy]: query.sortOrder }, { created_at: query.sortOrder }, { document_number: query.sortOrder }],
        }),
        prisma.stockConditionDocument.count({ where }),
    ]);
    return { items: await toResponses(rows), total, page: query.page, take, query };
};

export const detail = async (slug: string): Promise<ResponseStockConditionDTO> => {
    const row = await prisma.stockConditionDocument.findUnique({ where: { slug }, include: documentInclude });
    if (!row) throw new NotFoundError("Dokumen kondisi stok tidak ditemukan", "STOCK_DOCUMENT_NOT_FOUND");
    return (await toResponses([row]))[0]!;
};
