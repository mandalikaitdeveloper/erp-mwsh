import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import * as finishService from "./finish.service.js";
import type {
    ParamProdevProjectionDTO,
    QueryProdevProjectionDTO,
    RequestProdevProjectionDTO,
    RequestUpdateProdevProjectionDTO,
    ResponseProdevProjectionDTO,
} from "./projection.schema.js";
import * as projectionService from "./projection.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

const actorEmail = (c: ProdevContext): string => c.get("user").email;

/** The log line of a create. It names the items that Prodev created before the group, so a long list cuts the tail first (S02). */
const createNote = (projection: ResponseProdevProjectionDTO): string => {
    const skus = (projection.members ?? []).filter((member) => member.fg_created).map((member) => member.sku);
    const created = skus.length > 0 ? `; created items: ${skus.join(", ")}` : "";
    return `Created Prodev Projection ${projection.id}${created}; group ${projection.group_name} with ${projection.member_count} members`;
};

/** The log line part that names the items that an edit or a delete moved to Trash (S02). */
const trashedNote = (skus: string[]): string => (skus.length > 0 ? `; moved to Trash: ${skus.join(", ")}` : "");

export const listHandler = async (c: ProdevContext) =>
    sendSuccess(c, await projectionService.list(getValidated<QueryProdevProjectionDTO>(c, "query")), 200);

export const detailHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    return sendSuccess(c, await projectionService.detail(id), 200);
};

export const salesHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    return sendSuccess(c, await projectionService.salesCopies(id), 200);
};

export const bomHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    return sendSuccess(c, await projectionService.memberBoms(id), 200);
};

export const createHandler = async (c: ProdevContext) => {
    const body = getValidated<RequestProdevProjectionDTO>(c, "json");
    const result = await projectionService.create(body, actorEmail(c));
    await logActivity(c, "CREATE", createNote(result));
    return sendSuccess(c, result, 201);
};

export const updateHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestUpdateProdevProjectionDTO>(c, "json");
    const { projection, createdSkus, trashedSkus } = await projectionService.update(id, body, actorEmail(c));
    const created = createdSkus.length > 0 ? `; created items: ${createdSkus.join(", ")}` : "";
    await logActivity(c, "UPDATE", `Updated Prodev Projection ${projection.id} to version ${projection.version}${created}${trashedNote(trashedSkus)}; group ${projection.group_name}`);
    return sendSuccess(c, projection, 200);
};

export const deleteHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const { trashedSkus, ...result } = await projectionService.destroy(id, actorEmail(c));
    await logActivity(c, "DELETE", `Deleted Prodev Projection ${id}${trashedNote(trashedSkus)}`);
    return sendSuccess(c, result, 200);
};

export const finishHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const result = await finishService.finish(id, actorEmail(c));
    await logActivity(c, "UPDATE", `Finished Prodev Projection ${id}: ${result.member_count} FG items are now ACTIVE`);
    return sendSuccess(c, result, 200);
};
