import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { ApprovalPolicyPage } from "@/features/purchase/po/settings/components/approval-policy-page";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/system-settings/")({
    beforeLoad: ({ context }) => requirePermission(context.store, [PERMISSIONS.system.settingsManage]),
    component: ApprovalPolicyPage,
});
