import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/table/data";
import { fgMovementQueries } from "@/features/inventory/monitoring/fg/movement/movement.queries";
import { rmMovementQueries } from "@/features/inventory/monitoring/rm/movement/movement.queries";
import { recentColumns, type RecentRow } from "./recent-columns";

const RECENT_LIMIT = 8;

export function RecentTable() {
    // Pull the latest movements from both ledgers, merge, and show the freshest few.
    const fg = useQuery(fgMovementQueries.list({ take: RECENT_LIMIT, sortOrder: "desc" }));
    const rm = useQuery(rmMovementQueries.list({ take: RECENT_LIMIT, sortOrder: "desc" }));

    const isLoading = fg.isLoading || rm.isLoading;

    const rows: RecentRow[] = [
        ...(fg.data?.data ?? []).map(
            (m): RecentRow => ({
                id: `fg-${m.id}`,
                kind: "FG",
                code: m.fg_code,
                name: m.fg_name,
                location: m.location_code,
                qty: m.qty,
                type: m.type,
                date: m.created_at,
            }),
        ),
        ...(rm.data?.data ?? []).map(
            (m): RecentRow => ({
                id: `rm-${m.id}`,
                kind: "RM",
                code: m.rm_barcode ?? `RM-${m.rm_id}`,
                name: m.rm_name,
                location: m.location_code,
                qty: m.qty,
                type: m.type,
                date: m.created_at,
            }),
        ),
    ]
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .slice(0, RECENT_LIMIT);

    const subtitle = isLoading
        ? "Memuat…"
        : rows.length > 0
          ? `${rows.length} pergerakan stok terakhir`
          : "Belum ada pergerakan stok";

    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between">
                <div>
                    <CardTitle className="text-base font-bold tracking-tight text-foreground">
                        Mutasi Stok Terbaru
                    </CardTitle>
                    <p className="text-[13px] text-muted-foreground">{subtitle}</p>
                </div>
                <Link
                    to="/inventory/fg/movement"
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[13px] font-semibold text-gold transition-colors hover:bg-gold-soft"
                >
                    Lihat semua
                    <ArrowRight className="size-3.5" />
                </Link>
            </CardHeader>
            <CardContent>
                <DataTable
                    tableId="dashboard-recent"
                    columns={recentColumns}
                    data={rows}
                    page={1}
                    pageSize={rows.length || 1}
                    total={rows.length}
                    onPageChange={() => {}}
                    onPageSizeChange={() => {}}
                    getRowId={(row) => row.id}
                />
            </CardContent>
        </Card>
    );
}
