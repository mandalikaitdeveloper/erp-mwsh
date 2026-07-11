import { createFileRoute } from "@tanstack/react-router";
import { RbacSettingsPage } from "@/features/rbac/components";

export const Route = createFileRoute("/(application)/settings/")({
    component: RbacSettingsPage,
});
