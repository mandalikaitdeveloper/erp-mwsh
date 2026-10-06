import type { Context } from "hono";
import { csvResponse, sendSuccess } from "../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import { BadRequestError, ForbiddenError } from "../../../../lib/errors.js";
import type {
    ForecastArchiveScopeDTO,
    ParamForecastHistoryDTO,
    QueryForecastHistoryDTO,
} from "@erp/shared/forecast/history/history.schema";
import * as historyService from "./history.service.js";

const FG_SCOPES: ForecastArchiveScopeDTO[] = ["FG_GENERAL", "FG_OTHERS"];

const allowedScopes = (c: Context): ForecastArchiveScopeDTO[] => {
    const scopes: ForecastArchiveScopeDTO[] = [];
    if (hasPerm(c, "forecast:read")) scopes.push(...FG_SCOPES);
    if (hasPerm(c, "forecast:rm:read")) scopes.push("RM");
    return scopes;
};

const requireScope = (c: Context, scope: ForecastArchiveScopeDTO): void => {
    if (!allowedScopes(c).includes(scope)) {
        throw new ForbiddenError("Scope arsip tidak diizinkan", "FORBIDDEN");
    }
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryForecastHistoryDTO>(c, "query");
    if (query.scope) requireScope(c, query.scope);
    return sendSuccess(c, await historyService.index(allowedScopes(c), query), 200);
};

export const periodHandler = async (c: Context) => {
    const query = getValidated<Pick<QueryForecastHistoryDTO, "scope" | "month" | "year">>(
        c,
        "query",
    );
    if (!query.scope || query.month === undefined || query.year === undefined) {
        throw new BadRequestError("scope, month, dan year wajib diisi");
    }
    requireScope(c, query.scope);
    return sendSuccess(c, await historyService.period(query.scope, query.month, query.year), 200);
};

export const archiveDetailHandler = async (c: Context) => {
    const { archive_id } = getValidated<Required<Pick<ParamForecastHistoryDTO, "archive_id">>>(
        c,
        "param",
    );
    const item = await historyService.detail(archive_id);
    requireScope(c, item.scope);
    return sendSuccess(c, item, 200);
};

export const archiveRowsHandler = async (c: Context) => {
    const { archive_id } = getValidated<Required<Pick<ParamForecastHistoryDTO, "archive_id">>>(
        c,
        "param",
    );
    const query = getValidated<QueryForecastHistoryDTO>(c, "query");
    const item = await historyService.detail(archive_id);
    requireScope(c, item.scope);
    return sendSuccess(c, await historyService.rows(archive_id, query), 200);
};

export const archiveRowHandler = async (c: Context) => {
    const { archive_id, entity_key } = getValidated<
        Required<Pick<ParamForecastHistoryDTO, "archive_id" | "entity_key">>
    >(c, "param");
    const item = await historyService.detail(archive_id);
    requireScope(c, item.scope);
    return sendSuccess(c, await historyService.row(archive_id, entity_key), 200);
};

export const archiveExportHandler = async (c: Context) => {
    const { archive_id } = getValidated<Required<Pick<ParamForecastHistoryDTO, "archive_id">>>(
        c,
        "param",
    );
    const query = getValidated<QueryForecastHistoryDTO>(c, "query");
    const item = await historyService.detail(archive_id);
    requireScope(c, item.scope);
    return csvResponse(
        await historyService.exportCsv(archive_id, query),
        `forecast-history-${archive_id}.csv`,
    );
};
