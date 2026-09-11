import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { usePageTitle } from "@/components/providers/page-title";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { useActivityLogs } from "../use.activity-log";
import { ACTIVITY_LOG_DEFAULT_PAGE, ACTIVITY_LOG_DEFAULT_TAKE } from "../activity-log.queries";
import type { QueryActivityLogDTO } from "../activity-log.schema";
import { ActivityLogColumns } from "./table/columns";
import { ActivityLogFilterBar, type ActivityLogFilters } from "./filter-bar";
import { CleanActivityLogDialog } from "./clean-dialog";

const toDate = (s?: string): Date | undefined => {
    if (!s) return undefined;
    const d = new Date(`${s}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
};

const toDateTo = (s?: string): Date | undefined => {
    if (!s) return undefined;
    const d = new Date(`${s}T00:00:00+07:00`);
    if (Number.isNaN(d.getTime())) return undefined;
    d.setDate(d.getDate() + 1);
    return d;
};

export const buildActivityLogQueryParams = (
    filters: ActivityLogFilters,
    page: number,
    take: number,
): QueryActivityLogDTO | null => {
    if (filters.date_from && filters.date_to && filters.date_from > filters.date_to) {
        return null;
    }

    return {
        page,
        take,
        search: filters.search,
        email: filters.email,
        activity: filters.activity,
        date_from: toDate(filters.date_from),
        date_to: toDateTo(filters.date_to),
    };
};

export function ActivityLogPage() {
    usePageTitle("Log Aktivitas");

    const [page, setPage] = useState(ACTIVITY_LOG_DEFAULT_PAGE);
    const [take, setTake] = useState(ACTIVITY_LOG_DEFAULT_TAKE);
    const [filters, setFilters] = useState<ActivityLogFilters>({});
    const [cleanOpen, setCleanOpen] = useState(false);

    const invalidDateRange = !!(
        filters.date_from &&
        filters.date_to &&
        filters.date_from > filters.date_to
    );

    const queryParams = invalidDateRange ? null : buildActivityLogQueryParams(filters, page, take);

    const { data, isLoading } = useActivityLogs(queryParams);
    const columns = useMemo(() => ActivityLogColumns(), []);
    const items = data?.items ?? [];
    const total = data?.total ?? 0;

    return (
        <div className="flex w-full flex-col gap-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl md:text-[28px] font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">
                        Log Aktivitas
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Riwayat aktivitas sistem (login, perubahan data, pembersihan).
                    </p>
                </div>
                <Can perm={PERMISSIONS.activityLog.clean}>
                    <Button
                        variant="outline"
                        onClick={() => setCleanOpen(true)}
                        className="border-border h-9 rounded-lg"
                    >
                        <Trash2 className="size-4" /> Bersihkan
                    </Button>
                </Can>
            </div>

            <ActivityLogFilterBar
                filters={filters}
                onChange={(next) => {
                    setFilters(next);
                    setPage(1);
                }}
            />

            <Card className="border-border shadow-none">
                <CardContent className="p-4 md:p-6">
                    {isLoading ? (
                        <Skeleton className="h-64 w-full rounded-md" />
                    ) : (
                        <DataTable
                            tableId="activity-log-list"
                            columns={columns}
                            data={items}
                            page={page}
                            pageSize={take}
                            total={total}
                            onPageChange={setPage}
                            onPageSizeChange={(s) => {
                                setTake(s);
                                setPage(1);
                            }}
                        />
                    )}
                </CardContent>
            </Card>

            <CleanActivityLogDialog open={cleanOpen} onClose={() => setCleanOpen(false)} />
        </div>
    );
}
