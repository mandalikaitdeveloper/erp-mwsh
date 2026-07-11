import { createFileRoute } from "@tanstack/react-router";
import { userQueries } from "@/features/user/user.queries";
import { QueryUserSchema } from "@/features/user/user.schema";
import { UserManagementPage } from "@/features/user/components";

export const Route = createFileRoute("/(application)/user/")({
    validateSearch: (search) => QueryUserSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(userQueries.list(deps.search)),
    component: UserManagementPage,
});
