import { useMutation, useQueryClient, type Query } from "@tanstack/react-query";
import { PurchaseOrderCategoryEnumSchema, type PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ApiClientError } from "@/lib/api";
import { usePermissions } from "@/features/auth/use.permissions";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { poPermission, PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { PRODEV_KEY } from "@/features/prodev/projection.queries";
import { isLegacyClosed } from "./sign-off/sign-off.errors";
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { forecastRmKeys } from "./rm.queries";
import * as forecastRmService from "./rm.service";

/**
 * A Work Order or correction change moves the Recommendation list, the Purchase candidate pages, and the totals of
 * the Recommendation unit (T19, BR14b).
 */
function useInvalidateRecommendation() {
    const queryClient = useQueryClient();
    return () => void Promise.all([
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        invalidateRecommendationReads(queryClient),
    ]);
}

// The three screens that list Work Orders: Forecast RM, Prodev, and Discontinue.
const SCREEN_WORK_ORDER_ROOTS = [forecastRmKeys.all, [PRODEV_KEY], [DISCONTINUE_KEY]] as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * The category a PO read shows, or `null` when the query is no PO list or detail read. A list, feed, lines, or lines feed
 * query carries `category` in its key; `undefined` means no filter. A detail key holds only the slug, so the category comes
 * from the stored response, and a detail without data has none (PO4, P4-R12-F1).
 */
function poReadCategory(query: Query): PurchaseOrderCategoryDTO | undefined | null {
    const [, kind, param] = query.queryKey;
    if (kind === "list" || kind === "feed" || kind === "lines" || kind === "lines-feed") {
        const category = isRecord(param) ? param.category : undefined;
        if (category === undefined) return undefined;
        const parsed = PurchaseOrderCategoryEnumSchema.safeParse(category);
        return parsed.success ? parsed.data : null;
    }
    if (kind === "detail" && query.queryKey.length === 3) {
        const parsed = PurchaseOrderCategoryEnumSchema.safeParse(isRecord(query.state.data) ? query.state.data.category : undefined);
        return parsed.success ? parsed.data : null;
    }
    return null;
}

/**
 * A legacy unit that finished after the screen loaded (BR27): the old action answered 409 `RECOMMENDATION_LEGACY_CLOSED`.
 * Reads again the Work Order reads of the three screens, the Recommendation reads (the unit with `legacy_finished`), and
 * the PO reads that the token may open. `purchasePoKeys.all` holds every category, so each PO query is filtered by the
 * read key of its category (PN4, P4-R11-F1). The caller refreshes the Kandidat WO root, as its own list does. No retry.
 */
export function useRefreshAfterLegacyClosed() {
    const queryClient = useQueryClient();
    const { has, hasAny } = usePermissions();
    return () => {
        const mayRead = (query: Query): boolean => {
            const category = poReadCategory(query);
            if (category === null) return false;
            return category === undefined ? hasAny(PURCHASE_ORDER_READ_PERMISSIONS) : has(poPermission(category, "read"));
        };
        void Promise.all([
            ...SCREEN_WORK_ORDER_ROOTS.map((queryKey) => queryClient.invalidateQueries({ queryKey, type: "all" })),
            invalidateRecommendationReads(queryClient),
            queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, predicate: mayRead }),
        ]);
    };
}

/** The `onError` of a per-WO hook: only a finished legacy unit refreshes; every other error keeps the caller path. */
function useRefreshOnLegacyClosed() {
    const queryClient = useQueryClient();
    const refresh = useRefreshAfterLegacyClosed();
    return (error: unknown) => {
        if (!isLegacyClosed(error)) return;
        void queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
        refresh();
    };
}

export function useActionApproveRmWorkOrder() {
    const invalidate = useInvalidateRecommendation();
    const onError = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateWorkOrderDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateApproveDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.approveItemWorkOrder(item_id, body),
        onSuccess: invalidate,
        onError,
    });
}

export function useFormRmCorrection() {
    const invalidate = useInvalidateRecommendation();
    const onError = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateCorrectionDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.saveItemCorrection(item_id, body),
        onSuccess: invalidate,
        onError,
    });
}

export function useActionDeleteRmCorrection() {
    const invalidate = useInvalidateRecommendation();
    const onError = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDeleteDTO, ApiClientError, { item_id: string; body: RequestPurchaseRmCandidateCorrectionDeleteDTO }>({
        mutationFn: ({ item_id, body }) => forecastRmService.deleteItemCorrection(item_id, body),
        onSuccess: invalidate,
        onError,
    });
}
