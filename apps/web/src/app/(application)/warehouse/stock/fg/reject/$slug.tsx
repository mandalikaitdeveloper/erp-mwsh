import { createFileRoute, redirect } from "@tanstack/react-router";

// The old Dokumen reject URL. The condition document has the same slug.
export const Route = createFileRoute("/(application)/warehouse/stock/fg/reject/$slug")({
    beforeLoad: ({ params }) => {
        throw redirect({ to: "/warehouse/stock/fg/condition/$slug", params: { slug: params.slug } });
    },
});
