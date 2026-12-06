import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { OutletTransferForm } from "@/features/warehouse/item-stock/outlet/components/outlet-transfer-form";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/new")({
    // A Retur draft needs the transfer key of outlet item stock (FS01). The API answers 403 without it.
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.itemStockTransfer),
    component: NewOutletReturnPage,
});

function NewOutletReturnPage() {
    return <OutletTransferForm />;
}
