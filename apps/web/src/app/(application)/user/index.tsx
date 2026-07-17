import { createFileRoute } from "@tanstack/react-router";
import { userQueries } from "@/features/user/user.queries";
import { QueryUserSchema } from "@/features/user/user.schema";
import { UserManagementPage } from "@/features/user/components";
import { requirePermission } from "@/features/auth/require-permission";
import { jotaiStore } from "@/lib/store";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/user/")({
    validateSearch: (search) => QueryUserSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(userQueries.list(deps.search)),
    beforeLoad: () => requirePermission(jotaiStore, PERMISSIONS.user.read),
    component: UserManagementPage,
});
