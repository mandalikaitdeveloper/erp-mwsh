import prisma from "../../../../../config/prisma.js";
import type { SignOffUnit } from "../../internal/sign-off/sign-off-content.shared.js";
import { viewSignOff } from "../../internal/sign-off/sign-off.shared.js";
import type { QueryRmSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// RM Recommendation sign-off view of one planning group and month (docs/modules/forecast/wo-signature/api.md).
const unitOf = (input: { group: QueryRmSignOffDTO["group"]; month: number; year: number }): SignOffUnit => ({
    scope: "RM_GROUP", group: input.group, month: input.month, year: input.year,
});

export const view = (query: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> => viewSignOff(prisma, unitOf(query));
