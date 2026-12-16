import prisma from "../../../../config/prisma.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
import { approverRevoke, approverSignOff, type ApproverActor } from "../../forecast/internal/sign-off/sign-off.approver.shared.js";
import { revokeSignOff, signOff, viewSignOff, type SignOffActor } from "../../forecast/internal/sign-off/sign-off.shared.js";
import { projectionNotFound } from "../internal/prodev.lock.shared.js";
import type { QueryProdevSignOffDTO, RequestProdevRevokeDTO, RequestProdevSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// Prodev Recommendation sign-off of one Projection and month (docs/modules/forecast/wo-signature/api.md).
// ASSUMPTION A4: any Projection status; the only gate is a Work Order in the unit.
const unitOf = (projectionId: string, input: { month: number; year: number }): SignOffUnit => ({
    scope: "PRODEV", projectionId, month: input.month, year: input.year,
});

// An old Projection (no item member) is unknown here: 404 (S9a BR1, AC28).
const assertProjectionExists = async (projectionId: string): Promise<void> => {
    const projection = await prisma.prodevProjection.findFirst({
        where: { id: projectionId, members: { some: { item_id: { not: null } } } },
        select: { id: true },
    });
    if (!projection) throw projectionNotFound();
};

export const view = async (projectionId: string, query: QueryProdevSignOffDTO): Promise<ResponseSignOffDTO> => {
    await assertProjectionExists(projectionId);
    return viewSignOff(prisma, unitOf(projectionId, query));
};

export const sign = async (projectionId: string, body: RequestProdevSignOffDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> => {
    await assertProjectionExists(projectionId);
    return signOff(prisma, unitOf(projectionId, body), body.fingerprint, actor);
};

export const revoke = async (projectionId: string, body: RequestProdevRevokeDTO, actor: SignOffActor): Promise<ResponseSignOffDTO> => {
    await assertProjectionExists(projectionId);
    return revokeSignOff(prisma, unitOf(projectionId, body), actor);
};

// Approver "Diketahui" (BR26, BR27, A6): any of the three candidate-approve keys.
export const approverSign = async (projectionId: string, body: RequestProdevSignOffDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> => {
    await assertProjectionExists(projectionId);
    return approverSignOff(prisma, unitOf(projectionId, body), body.fingerprint, actor);
};

export const approverRevokeUnit = async (projectionId: string, body: RequestProdevRevokeDTO, actor: ApproverActor): Promise<ResponseSignOffDTO> => {
    await assertProjectionExists(projectionId);
    return approverRevoke(prisma, unitOf(projectionId, body), actor);
};
