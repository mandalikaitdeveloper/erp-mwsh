import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamProdevReferenceBomDTO,
    ParamProdevReferenceGroupDTO,
    QueryProdevAdoptableGroupDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
    QueryProdevRmOptionDTO,
} from "./options.schema.js";
import * as optionsService from "./options.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

export const fgOptionsHandler = async (c: ProdevContext) =>
    sendSuccess(c, await optionsService.listFgOptions(getValidated<QueryProdevFgOptionDTO>(c, "query")), 200);

export const adoptableGroupsHandler = async (c: ProdevContext) =>
    sendSuccess(c, await optionsService.listAdoptableGroups(getValidated<QueryProdevAdoptableGroupDTO>(c, "query")), 200);

export const referenceGroupsHandler = async (c: ProdevContext) =>
    sendSuccess(c, await optionsService.listReferenceGroups(getValidated<QueryProdevReferenceGroupDTO>(c, "query")), 200);

export const referenceMembersHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevReferenceGroupDTO>(c, "param");
    const query = getValidated<QueryProdevReferenceMemberDTO>(c, "query");
    return sendSuccess(c, await optionsService.listReferenceMembers(id, query), 200);
};

export const referenceBomHandler = async (c: ProdevContext) => {
    const { fg_slug } = getValidated<ParamProdevReferenceBomDTO>(c, "param");
    return sendSuccess(c, await optionsService.referenceBom(fg_slug), 200);
};

export const rmOptionsHandler = async (c: ProdevContext) =>
    sendSuccess(c, await optionsService.listRmOptions(getValidated<QueryProdevRmOptionDTO>(c, "query")), 200);
