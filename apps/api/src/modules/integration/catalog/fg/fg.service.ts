import prisma from "../../../../config/prisma.js";
import { catalogFgQuery, nextPage } from "../../../../lib/integration-catalog.js";
import { ResponseIntegrationFGSchema, type IntegrationCatalogPage, type QueryIntegrationCatalogDTO, type ResponseIntegrationFGDTO } from "./fg.schema.js";

// One row of the merged catalog read: live FG items, FG items whose role was removed or that are in Trash,
// and stored tombstones (lib/integration-catalog.ts → catalogFgQuery). `code` is items.sku (Q4, IM1b).
type FgRow = Omit<ResponseIntegrationFGDTO, "gender" | "status"> & { gender: string; status: string };

// The wire shape is frozen (Q4): the strict shared schema narrows gender and status to the closed enums,
// so a value outside them fails here instead of reaching a client.
const toDTO = (row: FgRow): ResponseIntegrationFGDTO => ResponseIntegrationFGSchema.parse(row);

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationFGDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, sql } = catalogFgQuery(query);
    const rows = await prisma.$queryRaw<FgRow[]>(sql);
    return nextPage(rows, query.take, toDTO, mode, serverTime);
};
