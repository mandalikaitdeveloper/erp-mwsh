import { queryOptions } from "@tanstack/react-query";
import type { RequestRecommendationApprovePreviewDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import * as approvalService from "./recommendation-approval.service";

export const RECOMMENDATION_APPROVAL_KEY = "purchase.po.recommendation-approval";

export const recommendationApprovalKeys = {
    all: [RECOMMENDATION_APPROVAL_KEY] as const,
    preview: (body: RequestRecommendationApprovePreviewDTO) => [...recommendationApprovalKeys.all, "preview", body] as const,
};

export const recommendationApprovalQueries = {
    // A read: the body is the scope of the dialog, so a changed scope is a new key ("Perbarui Pratinjau"). staleTime 0: a
    // scope that was read before is read again, because the classification can change after any writer (S1-R1-F2). It is read again on window focus too (S2-R3-F2).
    preview: (body: RequestRecommendationApprovePreviewDTO) =>
        queryOptions({ queryKey: recommendationApprovalKeys.preview(body), queryFn: () => approvalService.preview(body), staleTime: 0, refetchOnWindowFocus: true }),
};
