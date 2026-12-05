import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LIST_TAKE_DEFAULT } from "@erp/shared/lib/boundary";
import { usePageTitle } from "@/components/providers/page-title";
import { ApiClientError } from "@/lib/api";
import { QCEmpty, QCError, QCLoading } from "../../components/qc-ui";
import { samplingStandardQueries } from "../sampling-standard.queries";

export function SamplingStandardPage({ slug }: { slug: string }) {
    const detail = useQuery(samplingStandardQueries.detail(slug));
    const version = detail.data;
    const title = version && !detail.isError
        ? `Standar Sampling: ${version.status === "DRAFT" ? "Draft" : `Versi ${version.version_number}`}`
        : "Standar Sampling";
    usePageTitle(title);
    const status = detail.error instanceof ApiClientError ? detail.error.status : undefined;
    if (status === 403) throw detail.error;
    return (
        <div className="flex w-full flex-col gap-5">
            <Link to="/qc/sampling-standard" search={{ page: 1, take: LIST_TAKE_DEFAULT }} className="w-fit text-sm text-muted-foreground hover:underline">
                Standar Sampling
            </Link>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
            {detail.isLoading && <QCLoading />}
            {status === 404 && <QCEmpty title="Standar sampling tidak ditemukan" />}
            {detail.isError && status !== 404 && <QCError message="Standar sampling tidak dapat dimuat" onRetry={() => void detail.refetch()} />}
        </div>
    );
}
