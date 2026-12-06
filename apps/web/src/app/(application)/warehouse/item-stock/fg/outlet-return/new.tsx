import { createFileRoute, redirect } from "@tanstack/react-router";
import { validateOutletReturnSearch } from "@/features/warehouse/item-stock/outlet-return/outlet-return-search";

// A new receipt is refused from S7f (BR83): returns go through a transfer from Stok Item Outlet. A saved link lands on the list.
export const Route = createFileRoute("/(application)/warehouse/item-stock/fg/outlet-return/new")({
    beforeLoad: () => {
        throw redirect({ to: "/warehouse/item-stock/fg/outlet-return", search: validateOutletReturnSearch({}) });
    },
});
