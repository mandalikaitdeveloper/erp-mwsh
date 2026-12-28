import { createFileRoute } from "@tanstack/react-router";
import { parseListSearch } from "@/lib/list-search";
import { ParamPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PurchaseOrderAuthReadyGuard, requireAnyPurchaseOrderCapability } from "@/features/purchase/po/po-capability-guard";
import { PurchaseOrderFormPage } from "@/features/purchase/po/components/po-form-page";
import { PurchaseOrderRouteError } from "@/features/purchase/po/components/po-route-boundary";
import { EditDraftSearchSchema } from "@/features/purchase/po/po-wizard-search";
import { assertPurchaseOrderNotGone, poQueries } from "@/features/purchase/po/po.queries";

export const Route = createFileRoute("/(application)/purchase/po/$slug/edit")({
    validateSearch: (search) => parseListSearch(EditDraftSearchSchema, search),
    // The draft capability is checked on the page, once the PO shows its real category.
    beforeLoad: ({ context }) => requireAnyPurchaseOrderCapability(context.store, "read"),
    loader: ({ context, params }) => {
        if (!context.store.get(currentUserAtom)) return undefined;
        const { slug } = ParamPurchaseOrderSchema.parse(params);
        // A draft that an answer proved deleted is never served from the cache, e.g. after a browser back (R7-F1).
        assertPurchaseOrderNotGone(context.queryClient, slug);
        return context.queryClient.query({ ...poQueries.detail(slug), staleTime: "static" });
    },
    errorComponent: PurchaseOrderRouteError,
    component: () => {
        const { slug } = Route.useParams();
        const { focus, line } = Route.useSearch();
        const navigate = Route.useNavigate();
        return (
            <PurchaseOrderAuthReadyGuard>
                <PurchaseOrderFormPage
                    slug={slug}
                    focus={focus ? { action: focus, line } : undefined}
                    // `replace`: a reload or Back must not focus the field again.
                    onFocusHandled={() => void navigate({ search: (previous) => ({ ...previous, focus: undefined, line: undefined }), replace: true })}
                />
            </PurchaseOrderAuthReadyGuard>
        );
    },
});
