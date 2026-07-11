import { createFileRoute } from "@tanstack/react-router";
import { MockVendorReturnPage } from "@/mocks/purchase/vendor-return";

export const Route = createFileRoute("/(application)/purchase/vendor-return/")({
    component: MockVendorReturnPage,
});
