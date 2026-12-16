import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamProdevReferenceGroupDTO,
    ParamProdevReferenceRecipeDTO,
    QueryProdevAdoptableGroupDTO,
    QueryProdevComponentOptionDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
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

export const referenceRecipeHandler = async (c: ProdevContext) => {
    const { item_id } = getValidated<ParamProdevReferenceRecipeDTO>(c, "param");
    return sendSuccess(c, await optionsService.referenceRecipe(item_id), 200);
};

export const componentOptionsHandler = async (c: ProdevContext) =>
    sendSuccess(c, await optionsService.listComponentOptions(getValidated<QueryProdevComponentOptionDTO>(c, "query")), 200);
