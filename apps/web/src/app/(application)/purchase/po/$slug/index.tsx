import { createFileRoute } from "@tanstack/react-router";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { assertPurchaseOrderNotGone, poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderDetailPage } from "@/features/purchase/po/components";
import { requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderAuthReadyGuard } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { PurchaseOrderFormPage } from "@/features/purchase/po/components/po-form-page";
import { parseDetailDraftSearch } from "@/features/purchase/po/po-wizard-search";
import { currentUserAtom } from "@/features/auth/auth.store";

export const Route = createFileRoute("/(application)/purchase/po/$slug/")({
    validateSearch: parseDetailDraftSearch,
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: ({ context, params }) => {
        if (!context.store.get(currentUserAtom)) return undefined;
        const { slug } = ParamPurchaseOrderSchema.parse(params);
        // A draft that an answer proved deleted is never served from the cache, e.g. after a browser back (R7-F1).
        assertPurchaseOrderNotGone(context.queryClient, slug);
        return context.queryClient.query({ ...poQueries.detail(slug), staleTime: "static" });
    },
    component: DetailRoute,
    errorComponent: PurchaseOrderRouteError,
});

function DetailRoute() {
    const { slug } = Route.useParams();
    const { edit, focus, line } = Route.useSearch();
    return (
        <PurchaseOrderAuthReadyGuard>
            {edit ? <PurchaseOrderFormPage slug={slug} returnSection={edit} focus={focus ? { action: focus, line } : undefined} />
                : <PurchaseOrderDetailPage />}
        </PurchaseOrderAuthReadyGuard>
    );
}
