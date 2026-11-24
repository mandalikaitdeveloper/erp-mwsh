import prisma from "../../../../../config/prisma.js";
import type { SignOffUnit } from "../../internal/sign-off/sign-off-content.shared.js";
import { approverRevoke, approverSignOff, type ApproverActor } from "../../internal/sign-off/sign-off.approver.shared.js";
import { revokeSignOff, signOff, viewSignOff, type SignOffActor } from "../../internal/sign-off/sign-off.shared.js";
import type { QueryDiscontinueSignOffDTO, RequestDiscontinueRevokeDTO, RequestDiscontinueSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// Discontinue Recommendation sign-off of one month (docs/modules/forecast/wo-signature/api.md).
const unitOf = (input: { month: number; year: number }): SignOffUnit => ({ scope: "DISCONTINUE", month: input.month, year: input.year });

export const view = (query: QueryDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> => viewSignOff(prisma, unitOf(query));

export const sign = (body: RequestDiscontinueSignOffDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> =>
    signOff(prisma, unitOf(body), body.fingerprint, actor);

export const revoke = (body: RequestDiscontinueRevokeDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> =>
    revokeSignOff(prisma, unitOf(body), actor);

// Approver "Diketahui" (BR26, BR27, A6): any of the three candidate-approve keys.
export const approverSign = (body: RequestDiscontinueSignOffDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> =>
    approverSignOff(prisma, unitOf(body), body.fingerprint, actor);

export const approverRevokeUnit = (body: RequestDiscontinueRevokeDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> =>
    approverRevoke(prisma, unitOf(body), actor);
