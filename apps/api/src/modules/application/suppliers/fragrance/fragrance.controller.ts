import type { RequestFragranceReportDTO } from "./fragrance.schema.js";
import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as fragranceService from "./fragrance.service.js";
import type {
    RequestFragranceDTO,
    QueryFragranceDTO,
    ParamFragranceDTO,
} from "./fragrance.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const data  = await fragranceService.list(query);
    return sendSuccess(c, data, 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamFragranceDTO>(c, "param");
    const data     = await fragranceService.detail(slug);
    return sendSuccess(c, data, 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestFragranceDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Fragrance supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const body       = getValidated<Partial<RequestFragranceDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `Fragrance supplier: ${data.name} [${data.code}]`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft deleted fragrance supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamFragranceDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restored fragrance supplier ${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanTrashHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await fragranceService.cleanTrash(actorEmail);
    await logActivity(c, "CLEAN", `Cleaned ${data.deleted} trashed fragrance suppliers`);
    return sendSuccess(c, data, 200);
};

export const exportHandler = async (c: Context) => {
    const query  = getValidated<QueryFragranceDTO>(c, "query");
    const buffer = await fragranceService.exportCsv(query);
    return csvResponse(buffer, `suppliers-fragrance-export-${Date.now()}.csv`);
};

export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QueryFragranceDTO>(c, "query");
    const data  = await fragranceService.exportRows(query);
    return sendSuccess(c, data, 200);
};

export const reportPrintHandler = async (c: Context) => {
    const request = getValidated<RequestFragranceReportDTO>(c, "json");
    const data = await fragranceService.reportRows(request);
    await logActivity(c, "CREATE", `Report fragrance: print, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return sendSuccess(c, data, 200);
};

export const reportCsvHandler = async (c: Context) => {
    const request = getValidated<RequestFragranceReportDTO>(c, "json");
    const data = await fragranceService.reportCsv(request);
    await logActivity(c, "CREATE", `Report fragrance: csv, scope=${request.scope}, columns=${request.columns?.length ?? "default"}`);
    return csvResponse(data, "fragrance-report.csv");
};
