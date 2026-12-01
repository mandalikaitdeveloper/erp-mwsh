import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import * as unitConversionService from "./unit-conversion.service.js";
import type {
    QueryConvertUnitDTO,
    QueryUnitConversionDTO,
    RequestCreateUnitConversionDTO,
    RequestUnitConversionParamDTO,
    RequestUpdateUnitConversionDTO,
    ResponseUnitConversionDTO,
} from "./unit-conversion.schema.js";
import type { RequestUser } from "../../../../types/index.js";

type Level = ResponseUnitConversionDTO["levels"][number];

const levelText = ({ parent_quantity, parent_unit, child_quantity, child_unit }: Level): string =>
    `${parent_quantity} ${parent_unit.name} = ${child_quantity} ${child_unit.name}`;

const levelsText = (levels: Level[]): string => levels.map(levelText).join("; ");

// BR9: the log keeps the old and the new values. Only the changed parts go in, so a long conversion fits the 255-character column.
const describeChange = (before: ResponseUnitConversionDTO, after: ResponseUnitConversionDTO): string => {
    const oldLevels = new Set(before.levels.map(levelText));
    const newLevels = new Set(after.levels.map(levelText));
    const removed = before.levels.filter((level) => !newLevels.has(levelText(level)));
    const added = after.levels.filter((level) => !oldLevels.has(levelText(level)));

    const changes: string[] = [];
    if (before.name !== after.name) changes.push(`name "${before.name}" -> "${after.name}"`);
    if (before.base_unit.id !== after.base_unit.id) changes.push(`base unit ${before.base_unit.name} -> ${after.base_unit.name}`);
    if (removed.length > 0 || added.length > 0) changes.push(`levels [${levelsText(removed)}] -> [${levelsText(added)}]`);
    return `Unit conversion #${after.id}: ${changes.length > 0 ? changes.join(", ") : "no value change"}`;
};

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryUnitConversionDTO>(c, "query");
    return sendSuccess(c, await unitConversionService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitConversionParamDTO>(c, "param");
    return sendSuccess(c, await unitConversionService.detail(id), 200);
};

export const convertHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitConversionParamDTO>(c, "param");
    const query = getValidated<QueryConvertUnitDTO>(c, "query");
    return sendSuccess(c, await unitConversionService.convert(id, query), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestCreateUnitConversionDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await unitConversionService.create(body, actorEmail);
    await logActivity(c, "CREATE", `Unit conversion #${data.id}: ${data.name}, base ${data.base_unit.name}, levels [${levelsText(data.levels)}]`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitConversionParamDTO>(c, "param");
    const body = getValidated<RequestUpdateUnitConversionDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const { before, after } = await unitConversionService.update(id, body, actorEmail);
    await logActivity(c, "UPDATE", describeChange(before, after));
    return sendSuccess(c, after, 200);
};

export const deleteHandler = async (c: Context) => {
    const { id } = getValidated<RequestUnitConversionParamDTO>(c, "param");
    const { deleted, before } = await unitConversionService.remove(id);
    await logActivity(c, "DELETE", `Unit conversion #${before.id}: ${before.name}, base ${before.base_unit.name}, levels [${levelsText(before.levels)}]`);
    return sendSuccess(c, { deleted }, 200);
};
