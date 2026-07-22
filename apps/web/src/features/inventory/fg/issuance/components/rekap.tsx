import { useMemo, useState } from "react";
import { ChevronLeft, Download, FilterX, Search } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { cn } from "@/lib/utils";
import {
    useIssuanceRekapQuery,
    useIssuanceRekapTableState,
    useActionIssuance,
} from "../use.issuance";
import type { RekapItemDTO } from "@erp/shared/inventory/fg/issuance/issuance.schema";

function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

export function IssuanceRekap() {
    usePageTitle("Rekap Pengeluaran FG");
    const navigate = useNavigate();
    const table = useIssuanceRekapTableState();
    const { data, isLoading, isFetching } = useIssuanceRekapQuery(table.queryParams);
    const { exportRekapCsv } = useActionIssuance();
    const [searchInput, setSearchInput] = useState("");

    const channelCols = useMemo(() => {
        const map = new Map<string, string>();
        for (const row of data) {
            for (const c of row.channels) map.set(c.channel_code, c.channel_name);
        }
        return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [data]);

    const onExport = () => {
        exportRekapCsv.mutate(table.queryParams, {
            onSuccess: (blob) => downloadBlob(blob, `rekap-pengeluaran-fg-${table.queryParams.year}-${table.queryParams.month}.csv`),
        });
    };

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex items-center gap-4">
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                        navigate({
                            to: "/inventory/fg/issuance",
                            search: { page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" },
                        })
                    }
                    className="font-bold text-slate-500 hover:bg-slate-100 rounded-md"
                >
                    <ChevronLeft className="h-4 w-4 mr-1" /> Kembali
                </Button>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Rekap Pengeluaran FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Pivot qty per channel untuk satu periode.
                    </p>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-3 p-4 md:p-6">
                    <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-56">
                                <MonthPicker
                                    value={{ month: table.queryParams.month, year: table.queryParams.year }}
                                    onChange={({ month, year }) => table.setPeriod(year, month)}
                                />
                            </div>
                            <InputGroup className="w-full md:w-64 bg-white">
                                <InputGroupAddon>
                                    <Search className="h-4 w-4 text-slate-400" />
                                </InputGroupAddon>
                                <InputGroupInput
                                    placeholder="Cari nama produk..."
                                    value={searchInput}
                                    className="h-9 text-xs font-medium"
                                    onChange={(e) => {
                        setSearchInput(e.target.value);
                        table.patch({ search: e.target.value || undefined, page: 1 });
                    }}
                                />
                            </InputGroup>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button
                                variant="ghost"
                                size="sm"
                                className={cn("h-9", !table.hasActiveFilters && "invisible")}
                                onClick={table.resetFilters}
                            >
                                <FilterX className="h-4 w-4" />
                            </Button>
                            <Can perm={PERMISSIONS.inventory.fgIssuanceExport}>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="font-bold"
                                    onClick={onExport}
                                    disabled={exportRekapCsv.isPending}
                                >
                                    <Download className="h-4 w-4 mr-1" /> {exportRekapCsv.isPending ? "Mengekspor..." : "Export"}
                                </Button>
                            </Can>
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <div className="overflow-auto">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-border">
                                        <th className="text-left text-[9px] font-black uppercase px-3 py-2 sticky left-0 bg-slate-50">Kode</th>
                                        <th className="text-left text-[9px] font-black uppercase px-3 py-2">Produk</th>
                                        {channelCols.map(([code, name]) => (
                                            <th key={code} className="text-right text-[9px] font-black uppercase px-3 py-2 whitespace-nowrap">
                                                {name}
                                            </th>
                                        ))}
                                        <th className="text-right text-[9px] font-black uppercase px-3 py-2">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.length === 0 ? (
                                        <tr>
                                            <td colSpan={channelCols.length + 3} className="text-center text-xs text-slate-400 py-8">
                                                Tidak ada data untuk periode ini.
                                            </td>
                                        </tr>
                                    ) : (
                                        data.map((row: RekapItemDTO) => {
                                            const byCode = new Map(row.channels.map((c) => [c.channel_code, c.qty]));
                                            return (
                                                <tr key={row.fg_slug} className="border-b border-border hover:bg-slate-50/50">
                                                    <td className="px-3 py-2 sticky left-0 bg-white">
                                                        <span className="font-mono text-[10px] font-bold text-muted-foreground">{row.fg_code}</span>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <div className="flex flex-col">
                                                            <span className="text-sm font-bold text-foreground">{row.fg_name}</span>
                                                            {row.fg_size !== null && (
                                                                <span className="text-[9px] text-slate-400">{row.fg_size} ml</span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    {channelCols.map(([code]) => (
                                                        <td key={code} className="px-3 py-2 text-right font-mono text-xs">
                                                            {byCode.get(code) ?? 0}
                                                        </td>
                                                    ))}
                                                    <td className="px-3 py-2 text-right font-mono font-bold text-sm text-foreground">{row.total_qty}</td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
