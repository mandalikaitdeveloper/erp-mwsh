import { createFileRoute } from "@tanstack/react-router";
import { MockReceiptPage } from "@/mocks/purchase/receipt";

export const Route = createFileRoute("/(application)/purchase/receipt/")({
    component: RouteComponent,
});

function RouteComponent() {
    return <MockReceiptPage />;
}
