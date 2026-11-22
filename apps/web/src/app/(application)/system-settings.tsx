import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { ApprovalPolicyPage } from "@/features/purchase/po/settings/components/approval-policy-page";
import { PERMISSIONS } from "@/shared/permissions";
import { TransferPolicyCard } from "@/features/warehouse/transfer/policy/components/policy-card";

export const Route = createFileRoute("/(application)/system-settings")({
    beforeLoad: ({ context }) => requirePermission(context.store, [PERMISSIONS.system.settingsManage]),
    component: SystemSettingsPage,
});

function SystemSettingsPage() {
    return <div className="flex flex-col gap-5"><ApprovalPolicyPage /><TransferPolicyCard /></div>;
}
