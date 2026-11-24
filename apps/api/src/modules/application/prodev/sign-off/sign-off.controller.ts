import type { Context } from "hono";
import type { ParamProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { QueryProdevSignOffDTO, RequestProdevRevokeDTO, RequestProdevSignOffDTO } from "./sign-off.schema.js";
import * as signOffService from "./sign-off.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

const actorOf = (c: ProdevContext) => {
    const user = c.get("user");
    return { id: user.id, email: user.email };
};
const approverOf = (c: ProdevContext) => {
    const user = c.get("user");
    return { id: user.id, email: user.email, perms: user.perms, is_system: user.is_system };
};
const unitLabel = (projectionId: string, input: { month: number; year: number }) =>
    `Projection ${projectionId} ${String(input.month).padStart(2, "0")}/${input.year}`;

export const viewHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const query = getValidated<QueryProdevSignOffDTO>(c, "query");
    return sendSuccess(c, await signOffService.view(id, query), 200);
};

export const signHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevSignOffDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.sign(id, body, actor);
    await logActivity(c, "CREATE", `Tanda tangan rekomendasi Prodev ${unitLabel(id, body)}`);
    return sendSuccess(c, data, 201);
};

export const revokeHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevRevokeDTO>(c, "json");
    const actor = actorOf(c);
    const data = await signOffService.revoke(id, body, actor);
    await logActivity(c, "DELETE", `Tanda tangan rekomendasi Prodev ${unitLabel(id, body)} dibatalkan`);
    return sendSuccess(c, data, 200);
};

export const approverSignHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevSignOffDTO>(c, "json");
    const data = await signOffService.approverSign(id, body, approverOf(c));
    await logActivity(c, "CREATE", `Tanda tangan Diketahui rekomendasi Prodev ${unitLabel(id, body)}`);
    return sendSuccess(c, data, 201);
};

export const approverRevokeHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevRevokeDTO>(c, "json");
    const data = await signOffService.approverRevokeUnit(id, body, approverOf(c));
    await logActivity(c, "DELETE", `Tanda tangan Diketahui rekomendasi Prodev ${unitLabel(id, body)} dibatalkan`);
    return sendSuccess(c, data, 200);
};
