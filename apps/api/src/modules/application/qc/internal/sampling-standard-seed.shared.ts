import type { QCInspectionLevelDTO } from "@erp/shared/enums";
import { Prisma, type PrismaClient } from "@prisma/client";
import { SAMPLING_TEMPLATE } from "./sampling-template.shared.js";

// The first version step of the sampling standard (BR15, data.md → Seed, plan N6). The development seed calls it with
// the header values of its deployment, so this file holds no document code, revision, or date. One READ COMMITTED
// transaction: the table lock, the check for any version, then the database transition of a publish: the draft, the
// matrix of the template, then PUBLISHED. The insert, matrix, and publish guards of the database apply. The service
// rule "effective date today or later" does not: a seed can hold a version that was in force before the ERP held it.
// No event row: an event needs an idempotency key, and the seed has none (plan N6, ASSUMPTION of the start bundle).

/** The client of the caller; the step opens its own transaction (qc.shared.ts: only services import config/prisma). */
export type SamplingStandardSeedDb = Pick<PrismaClient, "$transaction">;

/** The header values that the caller gives; the template gives the basis, the AQL, the notes, and the matrix. */
export type FirstSamplingStandardHeader = Readonly<{
    document_code: string;
    revision: string;
    default_level: QCInspectionLevelDTO;
    full_inspection_limit: number;
    /** YYYY-MM-DD. */
    effective_from: string;
    /** The email of the actor of the seed: `created_by` and `published_by`. */
    actor_email: string;
}>;

/** `PUBLISHED`: the step published version 1. `VERSION_EXISTS`: a draft or a published version existed, so nothing changed. */
export type FirstSamplingStandardResult = { outcome: "PUBLISHED"; slug: string } | { outcome: "VERSION_EXISTS" };

/** The guards refuse every isolation level but READ COMMITTED (data.md → Data rules). */
const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 30_000 } as const;

/** No version exists under the table lock, so the publish gives number 1. */
const FIRST_VERSION_NUMBER = 1;

/**
 * Publishes version 1 from the template when `qc_sampling_standards` holds no row. A draft or a published version
 * stops the step without a change (data.md → Seed, the table of start states).
 */
export async function publishFirstSamplingStandard(db: SamplingStandardSeedDb, header: FirstSamplingStandardHeader): Promise<FirstSamplingStandardResult> {
    return db.$transaction(async (tx): Promise<FirstSamplingStandardResult> => {
        // The lock of "Buat Versi Baru" too (flow.md → Status lifecycle). It holds back every insert, update, and delete
        // of a standard and a second seed until the commit, so the check below stays true.
        await tx.$executeRaw`LOCK TABLE qc_sampling_standards IN SHARE ROW EXCLUSIVE MODE`;
        const existing = await tx.qCSamplingStandard.findFirst({ select: { id: true } });
        if (existing) return { outcome: "VERSION_EXISTS" };

        const draft = await tx.qCSamplingStandard.create({
            data: {
                slug: `qcs-${crypto.randomUUID()}`,
                document_code: header.document_code,
                revision: header.revision,
                basis: SAMPLING_TEMPLATE.basis,
                aql: SAMPLING_TEMPLATE.aql,
                default_level: header.default_level,
                full_inspection_limit: header.full_inspection_limit,
                effective_from: new Date(`${header.effective_from}T00:00:00.000Z`),
                notes: SAMPLING_TEMPLATE.notes,
                created_by: header.actor_email,
            },
            select: { id: true, slug: true },
        });
        // The ranges, then their cells (data.md → Lock protocol): two statements for the whole matrix (D09).
        const ranges = SAMPLING_TEMPLATE.ranges.map((range) => ({ id: crypto.randomUUID(), range }));
        await tx.qCSamplingRange.createMany({
            data: ranges.map(({ id, range }) => ({ id, standard_id: draft.id, lot_min: range.lot_min, lot_max: range.lot_max })),
        });
        await tx.qCSamplingCell.createMany({
            data: ranges.flatMap(({ id, range }) => range.cells.map((cell) => ({ range_id: id, level: cell.level, sample_size: cell.sample_size, ac: cell.ac }))),
        });
        // The publish transition of the service; the publish guard checks the stored matrix.
        await tx.qCSamplingStandard.update({
            where: { id: draft.id },
            data: {
                status: "PUBLISHED",
                version_number: FIRST_VERSION_NUMBER,
                published_by: header.actor_email,
                published_at: new Date(),
                version: { increment: 1 },
            },
        });
        return { outcome: "PUBLISHED", slug: draft.slug };
    }, TX_OPTIONS);
}
