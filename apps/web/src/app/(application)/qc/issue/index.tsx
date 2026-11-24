import { createFileRoute } from "@tanstack/react-router";
import { QueryQCIssueSchema, type QueryQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { issueQueries } from "@/features/qc/issue/issue.queries";
import { IssueListPage } from "@/features/qc/issue/components";
import { PERMISSIONS } from "@/shared/permissions";

// An invalid search string falls back to the default list instead of an error page.
const parseSearch = (search: Record<string, unknown>): QueryQCIssueDTO => {
    const parsed = QueryQCIssueSchema.safeParse(search);
    return parsed.success ? parsed.data : QueryQCIssueSchema.parse({});
};

export const Route = createFileRoute("/(application)/qc/issue/")({
    validateSearch: parseSearch,
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.issueRead),
    // The page shows list errors itself; a failed prefetch does not block it.
    loader: ({ context, deps }) => { void context.queryClient.query(issueQueries.list(deps.search)).catch(() => undefined); },
    component: IssueListRoute,
});

function IssueListRoute() {
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    return <IssueListPage search={search} onPatch={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })} />;
}
