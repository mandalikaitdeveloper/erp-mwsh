import { createFileRoute } from "@tanstack/react-router";
import { SamplingStandardPage } from "@/features/qc/sampling-standard/components/sampling-standard-page";
import { requireSamplingStandardRead } from "@/features/qc/sampling-standard/require-sampling-standard-read";

export const Route = createFileRoute("/(application)/qc/sampling-standard/$slug/")({
    beforeLoad: requireSamplingStandardRead,
    component: VersionRoute,
});

function VersionRoute() {
    const { slug } = Route.useParams();
    return <SamplingStandardPage key={slug} slug={slug} />;
}
