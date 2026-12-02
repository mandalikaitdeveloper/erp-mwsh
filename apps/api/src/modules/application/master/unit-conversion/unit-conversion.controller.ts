import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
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

// S26, L139: the conversion name and the unit names are user text. Every log line of this controller strips their control characters.
const levelText = ({ parent_quantity, parent_unit, child_quantity, child_unit }: Level): string =>
    `${parent_quantity} ${withoutControlChars(parent_unit.name)} = ${child_quantity} ${withoutControlChars(child_unit.name)}`;

const levelsText = (levels: Level[]): string => levels.map(levelText).join("; ");

const describeWhole = ({ id, name, base_unit, levels }: ResponseUnitConversionDTO): string =>
    `Unit conversion #${id}: ${withoutControlChars(name)}, base ${withoutControlChars(base_unit.name)}, levels [${levelsText(levels)}]`;

// BR9: the log keeps the old and the new values. Only the changed parts go in, so a long conversion fits the 255-character column.
const describeChange = (before: ResponseUnitConversionDTO, after: ResponseUnitConversionDTO): string => {
    const oldLevels = new Set(before.levels.map(levelText));
    const newLevels = new Set(after.levels.map(levelText));
    const removed = before.levels.filter((level) => !newLevels.has(levelText(level)));
    const added = after.levels.filter((level) => !oldLevels.has(levelText(level)));

    const changes: string[] = [];
    if (before.name !== after.name) changes.push(`name "${withoutControlChars(before.name)}" -> "${withoutControlChars(after.name)}"`);
    if (before.base_unit.id !== after.base_unit.id) {
        changes.push(`base unit ${withoutControlChars(before.base_unit.name)} -> ${withoutControlChars(after.base_unit.name)}`);
    }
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
    await logActivity(c, "CREATE", describeWhole(data));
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
    await logActivity(c, "DELETE", describeWhole(before));
    return sendSuccess(c, { deleted }, 200);
};
