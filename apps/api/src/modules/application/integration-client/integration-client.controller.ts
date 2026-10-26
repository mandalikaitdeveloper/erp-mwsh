import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import type { RequestUser } from "../../../types/index.js";
import * as integrationClientService from "./integration-client.service.js";
import type {
    ParamIntegrationApiKeyDTO, ParamIntegrationClientDTO, QueryIntegrationClientDTO, QueryIntegrationStockLocationOptionDTO,
    RequestIntegrationApiKeyDTO, RequestIntegrationClientDTO,
} from "./integration-client.schema.js";

const actorOf = (c: Context): string => (c.get("user") as RequestUser).email;

// BR18: one summary row per save; the assignment rows hold the full list of outlet changes.
// Both counts come before the codes, so the 255-character truncation of the log cuts only codes.
const outletSummary = ({ added, removed }: { added: string[]; removed: string[] }): string => {
    if (added.length === 0 && removed.length === 0) return "";
    const codes = (sign: string, list: string[]) =>
        list.length > 0 ? [`${sign}${list.slice(0, 5).join(", ")}${list.length > 5 ? ", …" : ""}`] : [];
    return `; outlet stok +${added.length} -${removed.length} (${[...codes("+", added), ...codes("-", removed)].join("; ")})`;
};

export const stockLocationOptionsHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationStockLocationOptionDTO>(c, "query");
    return sendSuccess(c, await integrationClientService.stockLocationOptions(query), 200);
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationClientDTO>(c, "query");
    return sendSuccess(c, await integrationClientService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    return sendSuccess(c, await integrationClientService.detail(code), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestIntegrationClientDTO>(c, "json");
    const { client, outlets } = await integrationClientService.create(body, actorOf(c));
    await logActivity(c, "CREATE", `Client integrasi: ${client.code}${outletSummary(outlets)}`);
    return sendSuccess(c, client, 201);
};

export const updateHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const body = getValidated<integrationClientService.UpdateIntegrationClientInput>(c, "json");
    const { client, outlets } = await integrationClientService.update(code, body, actorOf(c));
    await logActivity(c, "UPDATE", `Client integrasi: ${code}${outletSummary(outlets)}`);
    return sendSuccess(c, client, 200);
};

export const suspendHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const data = await integrationClientService.setStatus(code, "SUSPENDED", actorOf(c));
    await logActivity(c, "UPDATE", `Suspend client integrasi: ${code}`);
    return sendSuccess(c, data, 200);
};

export const activateHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const data = await integrationClientService.setStatus(code, "ACTIVE", actorOf(c));
    await logActivity(c, "UPDATE", `Aktifkan client integrasi: ${code}`);
    return sendSuccess(c, data, 200);
};

export const createKeyHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const body = getValidated<RequestIntegrationApiKeyDTO>(c, "json");
    const data = await integrationClientService.createKey(code, body, actorOf(c));
    // Hanya prefix yang dicatat — secret/hash tidak pernah masuk log.
    await logActivity(c, "CREATE", `API key integrasi ${code}: ${data.key_prefix}`);
    // Satu-satunya respons yang membawa plaintext key: jangan pernah disimpan cache browser/proxy.
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 201);
};

export const revokeKeyHandler = async (c: Context) => {
    const { code, prefix } = getValidated<ParamIntegrationApiKeyDTO>(c, "param");
    const data = await integrationClientService.revokeKey(code, prefix, actorOf(c));
    await logActivity(c, "UPDATE", `Revoke API key integrasi ${code}: ${prefix}`);
    return sendSuccess(c, data, 200);
};
