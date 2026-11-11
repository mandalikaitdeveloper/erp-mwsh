import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type {
    QueryDiscontinueMaterialDTO,
    RequestDiscontinueMaterialReportDTO,
    RequestDiscontinueWorkOrderSaveDTO,
} from "./material.schema.js";
import * as materialService from "./material.service.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryDiscontinueMaterialDTO>(c, "query");
    return sendSuccess(c, await materialService.listMaterials(query), 200);
};

export const saveWorkOrdersHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueWorkOrderSaveDTO>(c, "json");
    const user = c.get("user") as RequestUser;
    const result = await materialService.saveWorkOrders(body, { id: user.id, email: user.email });
    // S11: a replay returns the first result and writes no second activity log.
    if (!result.replayed) {
        await logActivity(c, "UPDATE", `Work Order Discontinue ${body.month}/${body.year}: ${result.created} dibuat, ${result.updated} diubah, ${result.deleted} dihapus, ${result.skipped.length} dilewati`);
    }
    return sendSuccess(c, result, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestDiscontinueMaterialReportDTO>(c, "json");
    const buffer = await materialService.reportCsv(request);
    await logActivity(c, "CREATE", `Report Discontinue material: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(buffer, "discontinue-material-report.csv");
};
