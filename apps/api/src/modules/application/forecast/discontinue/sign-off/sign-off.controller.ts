import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryDiscontinueSignOffDTO, RequestDiscontinueRevokeDTO, RequestDiscontinueSignOffDTO } from "./sign-off.schema.js";
import * as signOffService from "./sign-off.service.js";

const actorOf = (c: Context) => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};
const approverOf = (c: Context) => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email, perms: user.perms, is_system: user.is_system };
};
const unitLabel = (input: { month: number; year: number }) => `${String(input.month).padStart(2, "0")}/${input.year}`;

export const viewHandler = async (c: Context) => {
    const query = getValidated<QueryDiscontinueSignOffDTO>(c, "query");
    return sendSuccess(c, await signOffService.view(query), 200);
};

export const signHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueSignOffDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.sign(body, actor);
    await logActivity(c, "CREATE", `Tanda tangan rekomendasi Discontinue ${unitLabel(body)}`);
    return sendSuccess(c, data, 201);
};

export const revokeHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueRevokeDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.revoke(body, actor);
    await logActivity(c, "DELETE", `Tanda tangan rekomendasi Discontinue ${unitLabel(body)} dibatalkan`);
    return sendSuccess(c, data, 200);
};

export const approverSignHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueSignOffDTO>(c, "json");
    const data = await signOffService.approverSign(body, approverOf(c));
    await logActivity(c, "CREATE", `Tanda tangan Diketahui rekomendasi Discontinue ${unitLabel(body)}`);
    return sendSuccess(c, data, 201);
};

export const approverRevokeHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueRevokeDTO>(c, "json");
    const data = await signOffService.approverRevokeUnit(body, approverOf(c));
    await logActivity(c, "DELETE", `Tanda tangan Diketahui rekomendasi Discontinue ${unitLabel(body)} dibatalkan`);
    return sendSuccess(c, data, 200);
};
