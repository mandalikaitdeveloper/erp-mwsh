import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { serializeTableReportCsv } from "../../../../../lib/table-report.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { describeOutletReport } from "./outlet-report.shared.js";
import * as outletService from "./outlet.service.js";
import type {
    ParamItemStockOutletCardDTO,
    QueryItemStockOutletCardDTO,
    QueryItemStockOutletDTO,
    QueryItemStockOutletOptionDTO,
    QueryItemStockOutletReportDTO,
    RequestItemStockOutletAdjustDTO,
} from "./outlet.schema.js";

// Outlet item stock handlers (api.md → S7f delta; README BR85). Thin: each handler reads the validated input, calls one exported service
// function, writes one activity row on a first success of a write (S02), and answers through sendSuccess. Reads answer no-store.

const actorOf = (c: Context): { id: string; email: string } => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};

export const listOutletHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockOutletDTO>(c, "query");
    const data = await outletService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const optionsOutletHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockOutletOptionDTO>(c, "query");
    const data = await outletService.options(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

// A GET writes no activity log for a read (S02 covers mutations). The Kartu Stok is a read.
export const cardOutletHandler = async (c: Context) => {
    const { itemId } = getValidated<ParamItemStockOutletCardDTO>(c, "param");
    const query = getValidated<QueryItemStockOutletCardDTO>(c, "query");
    const data = await outletService.card(itemId, query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

// A report exports data, so it logs once after the service answers (S02, S18). The log holds no SKU, no outlet, and no quantity.
export const reportOutletHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockOutletReportDTO>(c, "query");
    const data = await outletService.reportList(query);
    await logActivity(c, "CREATE", describeOutletReport(query.format === "csv" ? "CSV" : "Cetak", data.columns.length));
    c.header("Cache-Control", "no-store");
    if (query.format === "csv") return csvResponse(serializeTableReportCsv(data), "stok-item-fg-outlet.csv");
    return sendSuccess(c, data, 200);
};

export const adjustOutletHandler = async (c: Context) => {
    const body = getValidated<RequestItemStockOutletAdjustDTO>(c, "json");
    const { data, item_sku } = await outletService.adjust(body, actorOf(c));
    // An identical retry returns the first result without a second activity log (BR85, S11).
    if (data.replayed) return sendSuccess(c, data, 200);
    // S26, L139: the reason is user text; the log line keeps none of its control characters.
    await logActivity(c, "CREATE",
        `Stok item FG outlet ${withoutControlChars(item_sku)} @${withoutControlChars(data.movement.outlet_slug)}: ${data.movement.movement_type} ${data.movement.qty} (${withoutControlChars(body.reason)})`);
    return sendSuccess(c, data, 201);
};
