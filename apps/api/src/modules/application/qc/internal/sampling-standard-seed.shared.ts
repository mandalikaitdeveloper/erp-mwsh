import type { QCInspectionLevelDTO } from "@erp/shared/enums";
import { Prisma, type PrismaClient } from "@prisma/client";
import { qcRequestHash, qcScope } from "./qc.shared.js";
import { businessDateValue, insertSamplingMatrix, loadStandard, toDetail, writeEvent } from "./sampling-standard.shared.js";
import { SAMPLING_TEMPLATE } from "./sampling-template.shared.js";

// The first version step of the sampling standard (BR15, data.md → Seed, plan N6). The development seed calls it with
// the header values of its deployment, so this file holds no document code, revision, or date. One READ COMMITTED
// transaction: the table lock, the check for any version, then the database transition of a publish: the draft, the
// matrix of the template, then PUBLISHED. The insert, matrix, and publish guards of the database apply. The service
// rule "effective date today or later" does not: a seed can hold a version that was in force before the ERP held it.
// The step writes the events CREATED and PUBLISHED, as "Buat Versi Baru" and "Terbitkan" do, so version 1 has its audit
// record (S14; plan T43). Each event gets a new key in the seed scope: nobody sends the seed again with a key.
// Simplified standard (docs/modules/qc/sampling-standard-simplify/, plan 2026-12-09 N2): version 1 gets a name from
// the header (BR1), is built from the ISO table (BR19: the template is the ISO matrix of AQL 4,0), and is the default,
// because it is the first published version (BR9). No read selects a version by its effective date (BR11).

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

/** The actor id of the seed events: the seed runs outside an account session. */
export const SAMPLING_STANDARD_SEED_ACTOR_ID = "seed";

/** The version name of the header document: "IK.QC.01.01 Rev 00" for document code IK.QC.01.01, revision 00 (BR1). */
const seedVersionName = (header: FirstSamplingStandardHeader): string => `${header.document_code} Rev ${header.revision}`;

/** An idempotency record of one seed event: the seed scope, a new key, and the hash of the header. */
const seedIdempotency = (header: FirstSamplingStandardHeader) => ({
    scope: qcScope("QC_SAMPLING_STANDARD_SEED", SAMPLING_STANDARD_SEED_ACTOR_ID),
    key: crypto.randomUUID(),
    hash: qcRequestHash({ ...header }),
});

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
                name: seedVersionName(header),
                // The insert guard refuses any other value (data.md → Data rules).
                iso_based: true,
                document_code: header.document_code,
                revision: header.revision,
                basis: SAMPLING_TEMPLATE.basis,
                aql: SAMPLING_TEMPLATE.aql,
                default_level: header.default_level,
                full_inspection_limit: header.full_inspection_limit,
                effective_from: businessDateValue(header.effective_from),
                notes: SAMPLING_TEMPLATE.notes,
                created_by: header.actor_email,
            },
            select: { id: true, slug: true },
        });
        await insertSamplingMatrix(tx, draft.id, SAMPLING_TEMPLATE.ranges);
        const actor = { id: SAMPLING_STANDARD_SEED_ACTOR_ID, email: header.actor_email };
        const created = toDetail(await loadStandard(tx, draft.id));
        await writeEvent(tx, { event_type: "CREATED", standard: draft, actor, idempotency: seedIdempotency(header), after: created, result: created });
        // The publish transition of the service; the publish guard checks the stored matrix. Under the table lock no
        // other version exists, so version 1 takes the default mark (BR9, flow.md → Status lifecycle).
        await tx.qCSamplingStandard.update({
            where: { id: draft.id },
            data: {
                status: "PUBLISHED",
                is_default: true,
                version_number: FIRST_VERSION_NUMBER,
                published_by: header.actor_email,
                published_at: new Date(),
                version: { increment: 1 },
            },
        });
        const published = toDetail(await loadStandard(tx, draft.id));
        await writeEvent(tx, {
            event_type: "PUBLISHED", standard: draft, actor, idempotency: seedIdempotency(header), before: created, after: published, result: published,
        });
        return { outcome: "PUBLISHED", slug: draft.slug };
    }, TX_OPTIONS);
}
