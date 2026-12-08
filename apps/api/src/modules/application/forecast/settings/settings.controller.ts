import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated, hasPerm } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamForecastGroupDTO,
    QueryForecastGroupDTO,
    RequestForecastGroupDTO,
} from "./settings.schema.js";
import type {
    QueryForecastItemOptionDTO,
    QueryForecastHistoryDTO,
    QueryForecastPercentageDTO,
    RequestForecastBootstrapConfirmDTO,
    RequestForecastBootstrapDTO,
    RequestForecastHistoryClearDTO,
    RequestForecastHorizonDTO,
    RequestForecastPercentageDTO,
    RequestForecastSettingDTO,
} from "./settings.schema.js";
import * as settingsService from "./settings.service.js";

const getActorEmail = (c: Context): string => (c.get("user") as RequestUser).email;

const getPermissions = (c: Context): {
    canManageStructure: boolean;
    canManageAcuan: boolean;
    canManageEdar: boolean;
} => {
    const user = c.get("user") as RequestUser;
    return {
        canManageStructure: user.is_system || hasPerm(c, "forecast:settings"),
        canManageAcuan: user.is_system || hasPerm(c, "forecast:acuan-manage"),
        canManageEdar: user.is_system || hasPerm(c, "forecast:edar-manage"),
    };
};

export const getGlobalSettingsHandler = async (c: Context) =>
    sendSuccess(c, await settingsService.getGlobalSettings(), 200);

export const updateGlobalSettingsHandler = async (c: Context) => {
    const data = getValidated<RequestForecastSettingDTO>(c, "json");
    const result = await settingsService.updateGlobalSettings(data, getActorEmail(c));
    await logActivity(c, "UPDATE", "Updated Forecast Settings global configuration");
    return sendSuccess(c, result, 200);
};

export const updateForecastHorizonHandler = async (c: Context) => {
    const data = getValidated<RequestForecastHorizonDTO>(c, "json");
    const result = await settingsService.updateForecastHorizon(data, getActorEmail(c));
    await logActivity(c, "UPDATE", `Forecast FG horizon settings: ${data.fg_horizon_months} bulan`);
    return sendSuccess(c, result, 200);
};

export const listGroupsHandler = async (c: Context) => {
    const query = getValidated<QueryForecastGroupDTO>(c, "query");
    return sendSuccess(c, await settingsService.listGroups(query), 200);
};

export const getGroupHandler = async (c: Context) => {
    const { id } = getValidated<ParamForecastGroupDTO>(c, "param");
    return sendSuccess(c, await settingsService.getGroup(id), 200);
};

export const createGroupHandler = async (c: Context) => {
    const data = getValidated<Omit<RequestForecastGroupDTO, "version">>(c, "json");
    const result = await settingsService.createGroup(data, getPermissions(c), getActorEmail(c));
    await logActivity(c, "CREATE", `Created Forecast Group ${result.name}`);
    return sendSuccess(c, result, 201);
};

export const updateGroupHandler = async (c: Context) => {
    const { id } = getValidated<ParamForecastGroupDTO>(c, "param");
    const data = getValidated<
        RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>
    >(c, "json");
    const result = await settingsService.updateGroup(id, data, getPermissions(c), getActorEmail(c));
    await logActivity(c, "UPDATE", `Updated Forecast Group ${result.name}`);
    return sendSuccess(c, result, 200);
};

export const deleteGroupHandler = async (c: Context) => {
    const { id } = getValidated<ParamForecastGroupDTO>(c, "param");
    const result = await settingsService.deleteGroup(id, getActorEmail(c));
    await logActivity(c, "DELETE", `Deleted Forecast Group ${id}`);
    return sendSuccess(c, result, 200);
};

export const listItemOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryForecastItemOptionDTO>(c, "query");
    return sendSuccess(c, await settingsService.listItemOptions(query), 200);
};

export const previewHandler = async (c: Context) => {
    const data = getValidated<RequestForecastBootstrapDTO>(c, "json");
    return sendSuccess(c, await settingsService.previewBootstrap(data), 200);
};

export const confirmBootstrapHandler = async (c: Context) => {
    const data = getValidated<RequestForecastBootstrapConfirmDTO>(c, "json");
    const result = await settingsService.confirmBootstrap(data, getPermissions(c), getActorEmail(c));
    await logActivity(c, "CREATE", `Confirmed Forecast Bootstrap: ${result.groups.length} group(s)`);
    return sendSuccess(c, result, 201);
};

export const getPercentagesHandler = async (c: Context) => {
    const query = getValidated<QueryForecastPercentageDTO>(c, "query");
    return sendSuccess(c, await settingsService.getPercentages(query), 200);
};

export const updatePercentagesHandler = async (c: Context) => {
    const data = getValidated<RequestForecastPercentageDTO>(c, "json");
    const result = await settingsService.updatePercentages(data, getActorEmail(c));
    await logActivity(c, "UPDATE", `Updated Forecast Growth for ${data.year}`);
    return sendSuccess(c, result, 200);
};

export const listHistoryHandler = async (c: Context) => {
    const query = getValidated<QueryForecastHistoryDTO>(c, "query");
    return sendSuccess(c, await settingsService.listHistory(query), 200);
};

export const clearHistoryHandler = async (c: Context) => {
    const body = getValidated<RequestForecastHistoryClearDTO>(c, "json");
    const result = await settingsService.clearHistory(body);
    await logActivity(c, "DELETE", `Cleared ${result.count} forecast config history record(s)`);
    return sendSuccess(c, result, 200);
};
