import prisma from "../../../../../config/prisma.js";
import type { SignOffUnit } from "../../internal/sign-off/sign-off-content.shared.js";
import { approverRevoke, approverSignOff, type ApproverActor } from "../../internal/sign-off/sign-off.approver.shared.js";
import { revokeSignOff, signOff, viewSignOff, type SignOffActor } from "../../internal/sign-off/sign-off.shared.js";
import type { QueryRmSignOffDTO, RequestRmRevokeDTO, RequestRmSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// RM Recommendation sign-off of one planning group and month (docs/modules/forecast/wo-signature/api.md).
const unitOf = (input: { group: QueryRmSignOffDTO["group"]; month: number; year: number }): SignOffUnit => ({
    scope: "RM_GROUP", group: input.group, month: input.month, year: input.year,
});

export const view = (query: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> => viewSignOff(prisma, unitOf(query));

export const sign = (body: RequestRmSignOffDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> =>
    signOff(prisma, unitOf(body), body.fingerprint, actor);

export const revoke = (body: RequestRmRevokeDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> =>
    revokeSignOff(prisma, unitOf(body), actor);

// Approver "Diketahui" (BR26, BR27): the key of the group is checked inside the core, under the unit lock.
export const approverSign = (body: RequestRmSignOffDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> =>
    approverSignOff(prisma, unitOf(body), body.fingerprint, actor);

export const approverRevokeUnit = (body: RequestRmRevokeDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> =>
    approverRevoke(prisma, unitOf(body), actor);
