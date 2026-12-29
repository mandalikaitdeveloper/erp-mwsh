import { useQueryClient, type Query } from "@tanstack/react-query";
import { PurchaseOrderCategoryEnumSchema, type PurchaseOrderCategoryDTO } from "@erp/shared";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, PURCHASE_ORDER_READ_PERMISSIONS } from "@/features/purchase/po/po-permissions";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { PRODEV_KEY } from "@/features/prodev/projection.queries";
import { forecastRmKeys } from "./rm.queries";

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
// removed in T30 with the candidates feature (its only caller is `useActionSignOffMutation`)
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

