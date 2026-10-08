import { createFileRoute } from "@tanstack/react-router";
import { OutletJsonUpload } from "@/features/outlet/upload/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/outlet/bardat/upload")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.outlet.bardatUpload),
    component: () => <OutletJsonUpload key="BARDAT" kind="BARDAT" />,
});
