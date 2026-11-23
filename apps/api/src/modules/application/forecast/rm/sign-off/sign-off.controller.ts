import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { QueryRmSignOffDTO, RequestRmRevokeDTO, RequestRmSignOffDTO } from "./sign-off.schema.js";
import * as signOffService from "./sign-off.service.js";

const actorOf = (c: Context) => {
    const user = c.get("user") as RequestUser;
    return { id: user.id, email: user.email };
};
const unitLabel = (input: { group: string; month: number; year: number }) =>
    `${input.group} ${String(input.month).padStart(2, "0")}/${input.year}`;

export const viewHandler = async (c: Context) => {
    const query = getValidated<QueryRmSignOffDTO>(c, "query");
    return sendSuccess(c, await signOffService.view(query), 200);
};

export const signHandler = async (c: Context) => {
    const body = getValidated<RequestRmSignOffDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.sign(body, actor);
    await logActivity(c, "CREATE", `Tanda tangan rekomendasi RM ${unitLabel(body)} oleh ${actor.email}`);
    return sendSuccess(c, data, 201);
};

export const revokeHandler = async (c: Context) => {
    const body = getValidated<RequestRmRevokeDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.revoke(body, actor);
    await logActivity(c, "DELETE", `Tanda tangan rekomendasi RM ${unitLabel(body)} dibatalkan oleh ${actor.email}`);
    return sendSuccess(c, data, 200);
};
