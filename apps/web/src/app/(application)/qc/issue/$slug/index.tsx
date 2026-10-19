import { createFileRoute } from "@tanstack/react-router";
import { ParamQCIssueSchema } from "@erp/shared/qc/issue/issue.schema";
import { requirePermission } from "@/features/auth/require-permission";
import { issueQueries } from "@/features/qc/issue/issue.queries";
import { IssueDetailPage } from "@/features/qc/issue/components";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/qc/issue/$slug/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.qc.issueRead),
    // The detail component shows 404 and other errors; a failed prefetch does not block the page.
    loader: ({ context, params }) => context.queryClient.prefetchQuery(issueQueries.detail(ParamQCIssueSchema.parse(params).slug)),
    component: IssueDetailRoute,
});

function IssueDetailRoute() {
    const { slug } = Route.useParams();
    return <IssueDetailPage slug={slug} />;
}
