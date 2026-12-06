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

/** The seed outcome: `SKIPPED` when the deployment did not opt in. */
export type QcSamplingStandardSeedOutcome = "SKIPPED" | "PUBLISHED" | "VERSION_EXISTS";

/**
 * Publishes version 1 when no version exists; a draft or a published version stays as it is (data.md → Seed). The
 * header is the work instruction of one organization, so the step runs only when `SEED_QC_SAMPLING_STANDARD=1`
 * (AGENTS.md → Project: no built-in organization). Another deployment creates its first version in "Standar Sampling".
 */
export async function seedQcSamplingStandard(
    prisma: PrismaClient,
    actorEmail: string,
    env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<QcSamplingStandardSeedOutcome> {
    if (env.SEED_QC_SAMPLING_STANDARD !== "1") {
        console.log("  QC sampling standard: skipped (set SEED_QC_SAMPLING_STANDARD=1 to publish IK.QC.01.01 Rev 00)");
        return "SKIPPED";
    }
    const result = await publishFirstSamplingStandard(prisma, { ...QC_SAMPLING_STANDARD_SEED_HEADER, actor_email: actorEmail });
    console.log("  QC sampling standard: %s", result.outcome === "PUBLISHED" ? `version 1 published (${result.slug})` : "a version exists, no change");
    return result.outcome;
}
