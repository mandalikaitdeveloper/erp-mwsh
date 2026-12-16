import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import type { IntegrationCatalogPage, QueryIntegrationCatalogDTO, ResponseIntegrationOutletDTO } from "./outlet.schema.js";

const OUTLET_SELECT = {
    slug: true, code: true, name: true, type: true, phone: true, address: true, latitude: true, longitude: true,
    created_at: true, updated_at: true, deleted_at: true,
} satisfies Prisma.OutletSelect;
type OutletRow = Prisma.OutletGetPayload<{ select: typeof OUTLET_SELECT }>;

// Koordinat Decimal → number, sama dengan mapper outlet yang ada.
const toDTO = (row: OutletRow): ResponseIntegrationOutletDTO => ({
    slug: row.slug, code: row.code, name: row.name, type: row.type, phone: row.phone, address: row.address,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationOutletDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs("slug", query);
    const rows = await prisma.outlet.findMany({ where, orderBy, take, select: OUTLET_SELECT });
    return nextPage("slug", rows, query.take, toDTO, mode, serverTime);
};
