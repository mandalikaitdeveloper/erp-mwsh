import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import type { ForecastHistoryIndexItemDTO, QueryForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/table/data";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useHistory, useHistoryDetail } from "../use.history";
import { formatForecastPeriod } from "../../components/period-label";
import { ArchiveView } from "./archive-view";

export function ForecastHistoryList() {
    usePageTitle("Arsip Periode");
    const search = useSearch({ from: "/(application)/forecast/history" });
    const navigate = useNavigate({ from: "/forecast/history" });
    const permission = usePermissions();
    const allowed = permission.hasAny([PERMISSIONS.forecast.read, PERMISSIONS.forecastRm.read]);
    const { archive_id, ...filters } = search;
    const list = useHistory(filters, allowed && !archive_id);
    const detail = useHistoryDetail(archive_id, allowed);
    const patch = (values: QueryForecastHistoryDTO) => { void navigate({ search: (previous) => ({ ...previous, ...values }), replace: true }); };
    const open = (row: ForecastHistoryIndexItemDTO) => { void navigate({ search: { archive_id: row.archive_id } }); };
    const columns: ColumnDef<ForecastHistoryIndexItemDTO>[] = [
        { id: "period", header: "Periode", cell: ({ row }) => formatForecastPeriod(row.original.month, row.original.year) },
        { id: "scope", header: "Scope", cell: ({ row }) => row.original.scope === "FG_GENERAL" ? "FG General" : row.original.scope === "FG_OTHERS" ? "FG Others" : "Seluruh RM reguler" },
        { id: "horizon", header: "Horizon tersimpan", cell: ({ row }) => row.original.horizon === null ? "Tidak tersedia" : `${row.original.horizon} bulan` },
        { id: "source", header: "Sumber", cell: ({ row }) => row.original.source ?? "Tidak tersedia" },
        { id: "finalizer", header: "Finalized oleh / waktu", cell: ({ row }) => <div>{row.original.finalized_by ?? "Tidak tersedia"}<p className="text-xs text-muted-foreground">{row.original.finalized_at?.toLocaleString("id-ID") ?? "Tidak tersedia"}</p></div> },
        { id: "completeness", header: "Kelengkapan", cell: ({ row }) => row.original.completeness === "COMPLETE" ? "Snapshot lengkap" : "FINALIZED lama — snapshot lengkap tidak tersedia" },
        { id: "open", header: "Buka", cell: ({ row }) => <Button variant="outline" size="sm" onClick={() => open(row.original)}>Lihat arsip</Button> },
    ];
    if (!allowed) return <p className="text-destructive">Anda tidak memiliki akses arsip.</p>;
    if (archive_id) return detail.isLoading ? <p>Memuat arsip…</p> : detail.isError ? <p className="text-destructive">Arsip tidak dapat diakses.</p> : detail.data ? <ArchiveView key={archive_id} context={detail.data} filters={filters} onFilters={patch} /> : null;
    return <div className="flex w-full flex-col gap-5"><h1 className="text-2xl font-bold tracking-tight">Arsip Periode</h1><p className="text-sm text-muted-foreground">Hasil finalisasi tersimpan untuk setiap scope dan periode. Master RM historis tetap dapat dibuka ketika Forecast FG aktif.</p><Input aria-label="Cari arsip" value={filters.search ?? ""} placeholder="Cari arsip…" onChange={(event) => patch({ search: event.target.value || undefined, page: 1 })} />
        {list.isLoading ? <p>Memuat arsip…</p> : list.isError ? <p className="text-destructive">Gagal memuat daftar arsip.</p> : list.data ? <DataTable tableId="forecast-history-index" columns={columns} data={list.data.items.filter((item) => permission.has(item.scope === "RM" ? PERMISSIONS.forecastRm.read : PERMISSIONS.forecast.read))} page={list.data.page} pageSize={list.data.take} total={list.data.total} onPageChange={(page) => patch({ page })} onPageSizeChange={(take) => patch({ take, page: 1 })} getRowId={(row) => row.archive_id} /> : null}
    </div>;
}
