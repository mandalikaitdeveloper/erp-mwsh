import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { QueryProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { useProdevProjection } from "@/features/prodev/use.projection";
import { formatLaunchPeriod, PRODEV_STATUS_LABELS } from "@/features/prodev/prodev.labels";

// The list route requires its search params; the schema defaults give a plain first page.
export const PRODEV_LIST_SEARCH = QueryProdevProjectionSchema.parse({});

interface Props {
    id: string;
    /** Header actions (edit, delete, finish), on the right of the title. */
    actions?: ReactNode;
    /** The detail tabs render here, under the header. */
    children?: ReactNode;
}

export function ProdevDetailShell({ id, actions, children }: Props) {
    const { projection, isLoading, isError, refetch } = useProdevProjection(undefined, id);
    usePageTitle(projection?.group_name ?? "Proyeksi New Launching");

    if (isError) {
        return (
            <div role="alert" className="flex flex-col items-center gap-3 py-16 text-center">
                <p className="text-sm font-bold text-foreground">Proyeksi gagal dimuat</p>
                <Button size="sm" variant="outline" onClick={() => void refetch()}>
                    Coba lagi
                </Button>
            </div>
        );
    }

    if (isLoading || !projection) {
        return (
            <div className="flex w-full flex-col gap-3" aria-busy="true">
                <Skeleton className="h-8 w-64" />
                <Skeleton className="h-4 w-96" />
            </div>
        );
    }

    const status = PRODEV_STATUS_LABELS[projection.status];

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-3">
                <Button asChild variant="ghost" size="sm" className="w-fit px-2 text-xs">
                    <Link to="/prodev" search={PRODEV_LIST_SEARCH}>
                        <ChevronLeft className="mr-1 size-4" /> Daftar Proyeksi
                    </Link>
                </Button>
                <div className="flex flex-wrap items-center gap-3">
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">{projection.group_name}</h1>
                    <StatusPill className={status.className}>{status.label}</StatusPill>
                    {actions && <div className="md:ml-auto">{actions}</div>}
                </div>
                <p className="text-sm text-muted-foreground">
                    {`Referensi ${projection.reference_group_name} · Launch ${formatLaunchPeriod(projection.launch_month, projection.launch_year)} · ${projection.horizon} bulan · ${projection.member_count} FG`}
                </p>
            </div>
            {children}
        </div>
    );
}
