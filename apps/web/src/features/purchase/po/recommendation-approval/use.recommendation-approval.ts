import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import type { RequestRecommendationApprovePreviewDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import {
    rejectOtherCommand,
    useActionRecommendationCommand,
    type RecommendationCommand,
    type RecommendationCommandOptions,
} from "@/features/forecast/recommendation/use.recommendation";
import { recommendationApprovalQueries } from "./recommendation-approval.queries";
import * as approvalService from "./recommendation-approval.service";

/**
 * The preview of the Setujui dialog; waits for a scope. `refresh` is "Perbarui Pratinjau": it always sends a new request,
 * also for the scope that the dialog shows now.
 */
export function useRecommendationApprovalPreview(body: RequestRecommendationApprovePreviewDTO | null) {
    const options = recommendationApprovalQueries.preview(body ?? { units: [] });
    const query = useQuery({ ...options, queryFn: body === null ? skipToken : options.queryFn });
    const { refetch } = query;
    const refresh = useCallback(() => (body === null ? Promise.resolve(null) : refetch()), [body, refetch]);
    return { ...query, refresh };
}

type ApproveBody = Extract<RecommendationCommand, { kind: "approve" }>["body"];

/**
 * Manager SC approve, level 2, and the Draft POs (BR7–BR12). `key` is the key of the dialog open: the send after
 * 409 RECOMMENDATION_GROUPING_REQUIRED with the chosen grouping keeps it (PI3).
 */
export function useActionRecommendationApprove(options: RecommendationCommandOptions) {
    const outcome = useActionRecommendationCommand("approve", options, (command, key, isCurrent) =>
        command.kind === "approve" ? approvalService.approve({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: ApproveBody, key: string) => outcome.submit({ kind: "approve", body }, key) };
}
