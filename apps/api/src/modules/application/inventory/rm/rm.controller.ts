import type { Context } from "hono";
import { sendSuccess, csvResponse } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as rmService from "./rm.service.js";
import * as exchangeRateService from "../../master/exchange-rate/exchange-rate.service.js";
import type { RequestRMDTO, QueryRMDTO, ParamRMDTO, RequestRMBulkForecastDTO } from "./rm.schema.js";
import type { RequestUser } from "../../../../types/index.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    return sendSuccess(c, await rmService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { slug } = getValidated<ParamRMDTO>(c, "param");
    return sendSuccess(c, await rmService.detail(slug), 200);
};

export const createHandler = async (c: Context) => {
    const body       = getValidated<RequestRMDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.create(body, actorEmail);
    await logActivity(c, "CREATE", `RM: ${data.name}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const body       = getValidated<Partial<RequestRMDTO>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.update(slug, body, actorEmail);
    await logActivity(c, "UPDATE", `RM #${slug}: ${data.name}`);
    return sendSuccess(c, data, 200);
};

export const setForecastEligibilityHandler = async (c: Context) => {
    const body = getValidated<RequestRMBulkForecastDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await rmService.setForecastEligibility(body.slugs, body.is_can_forecast, actorEmail);
    await logActivity(c, "UPDATE", `Set forecast eligibility ${body.is_can_forecast} for ${data.affected} RM`);
    return sendSuccess(c, data, 200);
};

export const softDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.softDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Soft-delete RM #${slug}`);
    return sendSuccess(c, data, 200);
};

export const restoreHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.restore(slug, actorEmail);
    await logActivity(c, "UPDATE", `Restore RM #${slug}`);
    return sendSuccess(c, data, 200);
};

export const forceDeleteHandler = async (c: Context) => {
    const { slug }   = getValidated<ParamRMDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.forceDelete(slug, actorEmail);
    await logActivity(c, "DELETE", `Hard-delete RM #${slug}`);
    return sendSuccess(c, data, 200);
};

export const cleanHandler = async (c: Context) => {
    const actorEmail = (c.get("user") as RequestUser).email;
    const data       = await rmService.clean(actorEmail);
    await logActivity(c, "CLEAN", "RM");
    return sendSuccess(c, data, 200);
};

export const exportCsvHandler = async (c: Context) => {
    const query  = getValidated<QueryRMDTO>(c, "query");
    const er     = await exchangeRateService.getLatest();
    const buffer = await rmService.exportCsv(query, er.rates);
    return csvResponse(buffer, `rm-export-${Date.now()}.csv`);
};

export const exportRowsHandler = async (c: Context) => {
    const query = getValidated<QueryRMDTO>(c, "query");
    const er    = await exchangeRateService.getLatest();
    const data  = await rmService.exportRows(query, er.rates);
    return sendSuccess(c, data, 200);
};
