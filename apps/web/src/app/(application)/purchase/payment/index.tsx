import { createFileRoute } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { requirePaymentAccess } from "@/features/purchase/payment/payment-access";
import { parsePaymentSearch } from "@/features/purchase/payment/payment-search";

// The page guard is UX only: the API enforces `purchase:payment:read` and the category reads on every read (AC24, BR17).
// T27 holds the route, guard, and search. The page component of T29 replaces `PaymentPagePlaceholder`.
function PaymentPagePlaceholder() {
    usePageTitle("Purchase Payment");
    return <h1 className="text-xl font-semibold">Purchase Payment</h1>;
}

export const Route = createFileRoute("/(application)/purchase/payment/")({
    beforeLoad: ({ context }) => requirePaymentAccess(context.store),
    // Each bad value is dropped, never an error page; the lists are infinite, so the URL has no `page` or `take` (FD04).
    validateSearch: (search) => parsePaymentSearch(search),
    component: PaymentPagePlaceholder,
});
