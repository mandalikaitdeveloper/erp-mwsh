import prisma from "../../../../config/prisma.js";
import { readBoundedFile } from "../../../../lib/atomic-json-file.js";
import { resolveOutletPeriodPath } from "../outlet.shared.js";
import type { OutletUploadKindDTO } from "@erp/shared/outlet/upload/upload.schema";
import { ResponseOutletViewSchema, type QueryOutletViewDTO, type ResponseOutletViewDTO } from "./view.schema.js";
import { ACTIVE_JSON_MAX_BYTES, parseSnapshot } from "./view.shared.js";
import { buildGrid } from "./view.utils.js";

export const grid = async (kind: OutletUploadKindDTO, query: QueryOutletViewDTO): Promise<ResponseOutletViewDTO> => {
    const bytes = await readBoundedFile(resolveOutletPeriodPath(kind, query.year, query.month), ACTIVE_JSON_MAX_BYTES);
    if (bytes === null) return buildGrid(kind, query, [], null, new Map(), new Map());
    const snapshot = parseSnapshot(bytes, query.year, query.month);
    // Historical rows remain visible when a master is deleted or becomes inactive.
    const outletCodes = [...new Set(snapshot.rows.map((row) => row.outlet_code))];
    const productCodes = [...new Set(snapshot.rows.map((row) => row.product_code))];
    const outletNames = new Map<string, string>();
    const productNames = new Map<string, string>();
    // Bound SQL parameters and concurrent connections even for 50k distinct codes.
    for (let offset = 0; offset < Math.max(outletCodes.length, productCodes.length); offset += 1000) {
        const [outlets, products] = await Promise.all([
            prisma.outlet.findMany({ where: { code: { in: outletCodes.slice(offset, offset + 1000) } }, select: { code: true, name: true } }),
            // S10 BR3: the name comes from the FG item with this SKU, also in Trash. A code without an FG item has no name.
            prisma.item.findMany({ where: { sku: { in: productCodes.slice(offset, offset + 1000) }, type: "FG" }, select: { sku: true, name: true } }),
        ]);
        outlets.forEach((row) => outletNames.set(row.code, row.name));
        products.forEach((row) => productNames.set(row.sku, row.name));
    }
    return ResponseOutletViewSchema.parse(buildGrid(kind, query, snapshot.rows, snapshot.revision,
        outletNames, productNames));
};
