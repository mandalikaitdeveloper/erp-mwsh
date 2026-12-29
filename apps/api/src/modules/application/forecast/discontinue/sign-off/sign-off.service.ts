import prisma from "../../../../../config/prisma.js";
import type { SignOffUnit } from "../../internal/sign-off/sign-off-content.shared.js";
import { viewSignOff } from "../../internal/sign-off/sign-off.shared.js";
import type { QueryDiscontinueSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// Discontinue Recommendation sign-off view of one month (docs/modules/forecast/wo-signature/api.md).
const unitOf = (input: { month: number; year: number }): SignOffUnit => ({ scope: "DISCONTINUE", month: input.month, year: input.year });

export const view = (query: QueryDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> => viewSignOff(prisma, unitOf(query));
