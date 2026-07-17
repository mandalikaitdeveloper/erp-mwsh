import { createFileRoute } from "@tanstack/react-router";
import { RbacSettingsPage } from "@/features/rbac/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { SYSTEM_ADMIN_PERMS } from "@/components/layout/sidebar.config";

export const Route = createFileRoute("/(application)/settings/")({
    beforeLoad: () => requirePermission(jotaiStore, SYSTEM_ADMIN_PERMS),
    component: RbacSettingsPage,
});
