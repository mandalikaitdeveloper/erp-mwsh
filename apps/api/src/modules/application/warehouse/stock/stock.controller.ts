import type { ItemType } from "@prisma/client";
import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import { serializeTableReportCsv } from "../../../../lib/table-report.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamItemStockCardDTO,
    QueryItemStockCardDTO,
    QueryItemStockDTO,
    QueryItemStockLocationsDTO,
    QueryItemStockSummaryDTO,
    RequestItemStockReportDTO,
    RequestItemStockSummaryReportDTO,
} from "./stock.schema.js";
import * as stockService from "./stock.service.js";
import { describeItemStockReport } from "./stock-report.shared.js";
import type { AdjustBody } from "./stock-write.shared.js";

// One handler set per item type: each type has its own routes and keys (api.md). Reads answer no-store.
export const createStockHandlers = (itemType: ItemType) => ({
    adjust: async (c: Context) => {
        const body = getValidated<AdjustBody>(c, "json");
        const user = c.get("user") as RequestUser;
        const { data, item_sku } = await stockService.adjust(itemType, body, { id: user.id, email: user.email });
        // An identical retry returns the first result without a second activity log (AC24, BR23).
        if (data.replayed) return sendSuccess(c, data, 200);
        // S26, L139: the reason is user text; the log line keeps none of its control characters.
        await logActivity(c, "CREATE",
            `Stok item ${itemType} ${item_sku} @${data.movement.location_slug}: ${body.mode} ${body.qty} (${withoutControlChars(body.reason)})`);
        return sendSuccess(c, data, 201);
    },
    list: async (c: Context) => {
        const query = getValidated<QueryItemStockDTO>(c, "query");
        const data = await stockService.list(itemType, query);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    summary: async (c: Context) => {
        const query = getValidated<QueryItemStockSummaryDTO>(c, "query");
        const data = await stockService.summary(itemType, query);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    // A GET writes no activity log (S02 covers mutations only).
    card: async (c: Context) => {
        const { itemId } = getValidated<ParamItemStockCardDTO>(c, "param");
        const query = getValidated<QueryItemStockCardDTO>(c, "query");
        const data = await stockService.card(itemType, itemId, query);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    locations: async (c: Context) => {
        const query = getValidated<QueryItemStockLocationsDTO>(c, "query");
        const data = await stockService.locations(query.purpose);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    // Reports (BR36). Each handler logs once, after the service answers (S02). The log holds no SKU or quantity.
    daftarCsv: async (c: Context) => {
        const body = getValidated<RequestItemStockReportDTO>(c, "json");
        const data = await stockService.reportDaftar(itemType, body);
        await logActivity(c, "CREATE", describeItemStockReport(itemType, "Daftar", "CSV", data.columns.length));
        return csvResponse(serializeTableReportCsv(data), `stok-item-${itemType.toLowerCase()}-daftar.csv`);
    },
    daftarPrint: async (c: Context) => {
        const body = getValidated<RequestItemStockReportDTO>(c, "json");
        const data = await stockService.reportDaftar(itemType, body);
        await logActivity(c, "CREATE", describeItemStockReport(itemType, "Daftar", "Cetak", data.columns.length));
        return sendSuccess(c, data, 200);
    },
    ringkasanCsv: async (c: Context) => {
        const body = getValidated<RequestItemStockSummaryReportDTO>(c, "json");
        const data = await stockService.reportRingkasan(itemType, body);
        await logActivity(c, "CREATE", describeItemStockReport(itemType, "Ringkasan", "CSV", data.columns.length));
        return csvResponse(serializeTableReportCsv(data), `stok-item-${itemType.toLowerCase()}-ringkasan.csv`);
    },
    ringkasanPrint: async (c: Context) => {
        const body = getValidated<RequestItemStockSummaryReportDTO>(c, "json");
        const data = await stockService.reportRingkasan(itemType, body);
        await logActivity(c, "CREATE", describeItemStockReport(itemType, "Ringkasan", "Cetak", data.columns.length));
        return sendSuccess(c, data, 200);
    },
});
