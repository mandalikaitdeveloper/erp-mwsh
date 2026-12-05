import { useQuery } from "@tanstack/react-query";
import type { QueryQCSamplingStandardDTO } from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { usePageTitle } from "@/components/providers/page-title";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { QCError } from "../../components/qc-ui";
import { ApiClientError } from "@/lib/api";
import { samplingStandardQueries } from "../sampling-standard.queries";

export function SamplingStandardListPage({ search }: { search: QueryQCSamplingStandardDTO }) {
    usePageTitle("Standar Sampling");
    const list = useQuery(samplingStandardQueries.list(search));
    if (list.error instanceof ApiClientError && list.error.status === 403) throw list.error;
    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">Standar Sampling</h1>
            {list.isLoading && <div aria-busy="true" aria-label="Memuat data"><TableSkeleton /></div>}
            {list.isError && <QCError message="Standar sampling tidak dapat dimuat" onRetry={() => void list.refetch()} />}
        </div>
    );
}
