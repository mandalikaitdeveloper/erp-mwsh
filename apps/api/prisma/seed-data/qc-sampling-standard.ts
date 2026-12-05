import type { PrismaClient } from "@prisma/client";
import {
    publishFirstSamplingStandard,
    type FirstSamplingStandardHeader,
} from "../../src/modules/application/qc/internal/sampling-standard-seed.shared.js";

// The development seed of the sampling standard (BR15, data.md → Seed, plan N6 and T27). The step of the qc feature
// holds the template and the transaction; this file holds only the header values of the deployment document.
// The effective date is historical on purpose: IK.QC.01.01 Rev 00 was in force before the ERP held it.
export const QC_SAMPLING_STANDARD_SEED_HEADER: Omit<FirstSamplingStandardHeader, "actor_email"> = {
    document_code: "IK.QC.01.01",
    revision: "00",
    default_level: "III",
    full_inspection_limit: 3,
    effective_from: "2026-07-13",
};

/** Publishes version 1 when no version exists; a draft or a published version stays as it is (data.md → Seed). */
export async function seedQcSamplingStandard(prisma: PrismaClient, actorEmail: string): Promise<void> {
    const result = await publishFirstSamplingStandard(prisma, { ...QC_SAMPLING_STANDARD_SEED_HEADER, actor_email: actorEmail });
    console.log("  QC sampling standard: %s", result.outcome === "PUBLISHED" ? `version 1 published (${result.slug})` : "a version exists, no change");
}
