import type { Prisma } from "@prisma/client";
import type { QCClient } from "./qc.shared.js";

// The active version of the sampling standard (BR6, flow.md → Status lifecycle). The sampling standard service and
// the Incoming service both read it, so it lives in the shared folder of the qc feature (A02). Each reader takes the
// business date as an argument; the caller passes today in Asia/Jakarta.

/** The ranges in lot order and the cells in level order: one statement for each of the three tables (D09). */
export const samplingStandardInclude = {
    ranges: { orderBy: { lot_min: "asc" }, include: { cells: { orderBy: { level: "asc" } } } },
} satisfies Prisma.QCSamplingStandardInclude;
export type SamplingStandardRow = Prisma.QCSamplingStandardGetPayload<{ include: typeof samplingStandardInclude }>;

/** A published version that starts on or before the date; a draft is never active (BR6). */
const activeWhere = (businessDate: string): Prisma.QCSamplingStandardWhereInput => ({
    status: "PUBLISHED",
    effective_from: { lte: new Date(`${businessDate}T00:00:00.000Z`) },
});

/** The latest effective date wins; on equal dates the highest version number (BR6). Index: qc_sampling_standards_active_idx. */
const ACTIVE_ORDER = [{ effective_from: "desc" }, { version_number: "desc" }] satisfies Prisma.QCSamplingStandardOrderByWithRelationInput[];

/** The version that is active on `businessDate` (YYYY-MM-DD), with its matrix; null when none is active. */
export async function readActiveSamplingStandard(client: QCClient, businessDate: string): Promise<SamplingStandardRow | null> {
    return client.qCSamplingStandard.findFirst({ where: activeWhere(businessDate), orderBy: ACTIVE_ORDER, include: samplingStandardInclude });
}

/** The id of the version that is active on `businessDate`: one statement, for the `is_active` mark of a read. */
export async function findActiveSamplingStandardId(client: QCClient, businessDate: string): Promise<string | null> {
    const active = await client.qCSamplingStandard.findFirst({ where: activeWhere(businessDate), orderBy: ACTIVE_ORDER, select: { id: true } });
    return active?.id ?? null;
}
