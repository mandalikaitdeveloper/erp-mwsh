import type { z } from "zod";
import {
    RequestRecommendationRejectSchema,
    type RequestRecommendationRejectDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";

/**
 * The Tolak form holds the reason only (ui.md → Forms, BR13). The units, fingerprints, and sign-off ids come from the
 * read, never from a field. The reason schema is the one of the contract, so the limits and messages cannot drift (FF02).
 */
export const RecommendationRejectFormSchema = RequestRecommendationRejectSchema.pick({ reason: true });
export type RecommendationRejectFormValues = z.input<typeof RecommendationRejectFormSchema>;

/** One unit of the Tolak request: the wire fields of the contract. */
export type RecommendationRejectEntry = RequestRecommendationRejectDTO["units"][number];

/** The request body without the key: the dialog adds the key of its open (FS10). Extra fields of a read unit are dropped. */
export function toRecommendationRejectRequest(
    units: readonly RecommendationRejectEntry[],
    values: RecommendationRejectFormValues,
): Omit<RequestRecommendationRejectDTO, "idempotency_key"> {
    return {
        units: units.map(({ unit, fingerprint, maker_sign_off_id }) => ({ unit, fingerprint, maker_sign_off_id })),
        reason: values.reason.trim(),
    };
}
