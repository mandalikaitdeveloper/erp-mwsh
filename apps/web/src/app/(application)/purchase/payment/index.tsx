import { createFileRoute } from "@tanstack/react-router";
import { PaymentPage } from "@/features/purchase/payment/components/payment-page";
import { requirePaymentAccess } from "@/features/purchase/payment/payment-access";
import { parsePaymentSearch } from "@/features/purchase/payment/payment-search";

// The page guard is UX only: the API enforces `purchase:payment:read` and the category reads on every read (AC24, BR17).
export const Route = createFileRoute("/(application)/purchase/payment/")({
    beforeLoad: ({ context }) => requirePaymentAccess(context.store),
    // Each bad value is dropped, never an error page; the lists are infinite, so the URL has no `page` or `take` (FD04).
    validateSearch: (search) => parsePaymentSearch(search),
    component: PaymentPage,
});
