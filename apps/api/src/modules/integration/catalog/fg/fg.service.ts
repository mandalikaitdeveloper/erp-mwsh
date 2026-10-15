import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import type { IntegrationCatalogPage, QueryIntegrationCatalogDTO, ResponseIntegrationFGDTO } from "./fg.schema.js";

const FG_SELECT = {
    slug: true, code: true, name: true, gender: true, status: true, description: true, is_others: true,
    created_at: true, updated_at: true, deleted_at: true,
    size: { select: { size: true } },
    category: { select: { name: true } },
    unit: { select: { name: true } },
} satisfies Prisma.FinishGoodSelect;
type FGRow = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

// Mengikuti mapper FG yang ada (fg.service.ts: category/unit = name, size = angka).
const toDTO = (row: FGRow): ResponseIntegrationFGDTO => ({
    slug: row.slug, code: row.code, name: row.name, gender: row.gender, status: row.status,
    size: row.size?.size ?? null, category: row.category?.name ?? null, unit: row.unit?.name ?? null,
    description: row.description, is_others: row.is_others,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationFGDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs(query);
    const rows = await prisma.finishGood.findMany({ where, orderBy, take, select: FG_SELECT });
    return nextPage(rows, query.take, toDTO, mode, serverTime);
};
