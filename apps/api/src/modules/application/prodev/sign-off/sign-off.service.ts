import prisma from "../../../../config/prisma.js";
import type { SignOffUnit } from "../../forecast/internal/sign-off/sign-off-content.shared.js";
import { viewSignOff } from "../../forecast/internal/sign-off/sign-off.shared.js";
import { projectionNotFound } from "../internal/prodev.lock.shared.js";
import type { QueryProdevSignOffDTO, ResponseSignOffDTO } from "./sign-off.schema.js";

// Prodev Recommendation sign-off view of one Projection and month (docs/modules/forecast/wo-signature/api.md).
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
