import { createFileRoute } from "@tanstack/react-router";
import { OutletJsonUpload } from "@/features/outlet/upload/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/sales/upload")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.salesUpload),
    component: () => <OutletJsonUpload key="SALES" kind="SALES" />,
});
