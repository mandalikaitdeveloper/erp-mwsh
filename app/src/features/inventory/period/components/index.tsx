import { useMemo, useState } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { CalendarDays, Lock, LockKeyhole, Eye } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { usePageTitle } from "@/components/providers/page-title";
import { apiFetch } from "@/lib/api";
import { cn, ParseDate } from "@/lib/utils";
import { usePeriodList, useClosePeriod } from "../use.period";
import type { ResponsePeriodDTO } from "../period.schema";
import { PeriodDetailDialog } from "./period-detail";

const MONTHS = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

interface StockLocation {
    id: number;
    code: string;
    name: string;
    kind: "Gudang" | "Outlet";
}

type MasterList = { data: { id: number; code: string; name: string }[]; len: number };

function useStockLocations() {
    const warehouses = useQuery(queryOptions({
        queryKey: ["master.warehouse.all"],
        queryFn: () => apiFetch<MasterList>("/master/warehouse", { searchParams: { take: 500 } }),
        staleTime: 5 * 60 * 1000,
    }));
    const outlets = useQuery(queryOptions({
        queryKey: ["master.outlet.all"],
        queryFn: () => apiFetch<MasterList>("/master/outlet", { searchParams: { take: 500 } }),
        staleTime: 5 * 60 * 1000,
    }));

    const locations = useMemo<StockLocation[]>(() => [
        ...(warehouses.data?.data ?? []).map((w) => ({ ...w, kind: "Gudang" as const })),
        ...(outlets.data?.data ?? []).map((o) => ({ ...o, kind: "Outlet" as const })),
    ], [warehouses.data, outlets.data]);

    return { locations, isLoading: warehouses.isLoading || outlets.isLoading };
}

export function PeriodCloseList() {
    usePageTitle("Tutup Periode");
    const now = new Date();
    const { locations, isLoading: locLoading } = useStockLocations();

    const [locationId, setLocationId] = useState(0);
    const [year, setYear] = useState(now.getFullYear());
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [detail, setDetail] = useState<ResponsePeriodDTO | null>(null);

    const { data: periods, isLoading, isFetching } = usePeriodList(locationId);
    const close = useClosePeriod();

    const selectedLocation = locations.find((l) => l.id === locationId);
    const locationLabel = selectedLocation ? `${selectedLocation.code} — ${selectedLocation.name}` : "";
    const alreadyClosed = periods.some((p) => p.year === year && p.month === month && p.status === "CLOSED");
    const yearOptions = [now.getFullYear(), now.getFullYear() - 1, now.getFullYear() - 2];

    const handleClose = async () => {
        await close.mutateAsync({ location_id: locationId, year, month }).catch(() => {});
        setConfirmOpen(false);
    };

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-1">
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Tutup Periode</h1>
                <p className="text-sm text-muted-foreground font-medium">Kunci stok akhir bulan per lokasi — snapshot tersimpan & periode tidak bisa diubah.</p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-4 md:p-6">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
                        <Field label="LOKASI">
                            <select className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                                value={locationId} disabled={locLoading}
                                onChange={(e) => setLocationId(Number(e.target.value))}>
                                <option value={0} disabled>{locLoading ? "Memuat lokasi..." : "Pilih lokasi..."}</option>
                                {locations.map((l) => (
                                    <option key={`${l.kind}-${l.id}`} value={l.id}>[{l.kind}] {l.code} — {l.name}</option>
                                ))}
                            </select>
                        </Field>
                        <Field label="TAHUN">
                            <select className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                                value={year} onChange={(e) => setYear(Number(e.target.value))}>
                                {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                            </select>
                        </Field>
                        <Field label="BULAN">
                            <select className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                                value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                            </select>
                        </Field>
                        <Button size="sm" className="h-9 font-bold bg-primary hover:bg-primary/90 text-primary-foreground"
                            disabled={!locationId || alreadyClosed || close.isPending}
                            onClick={() => setConfirmOpen(true)}>
                            <LockKeyhole className="h-4 w-4 mr-1.5" />
                            {alreadyClosed ? "Sudah Ditutup" : "Tutup Periode"}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <h2 className="text-sm font-black uppercase tracking-widest text-muted-foreground">Riwayat Periode</h2>
                </CardHeader>
                <CardContent className="p-4 md:p-6 border-t border-border">
                    {!locationId ? (
                        <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
                            <CalendarDays className="h-8 w-8 opacity-40" />
                            <p className="text-sm font-medium">Pilih lokasi untuk melihat riwayat periode.</p>
                        </div>
                    ) : isLoading || isFetching ? <TableSkeleton /> : periods.length === 0 ? (
                        <div className="py-12 text-center text-sm text-muted-foreground">Belum ada periode untuk lokasi ini.</div>
                    ) : (
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="border-b border-border text-left text-[9px] font-black uppercase text-muted-foreground">
                                    <th className="py-2 pr-3">Periode</th>
                                    <th className="py-2 pr-3">Status</th>
                                    <th className="py-2 pr-3">Ditutup</th>
                                    <th className="py-2 pr-3">Oleh</th>
                                    <th className="py-2 pl-3 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {periods.map((p) => (
                                    <tr key={p.id} className="border-b border-border/60">
                                        <td className="py-2.5 pr-3 font-bold text-foreground">{MONTHS[p.month - 1]} {p.year}</td>
                                        <td className="py-2.5 pr-3">
                                            <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-black uppercase",
                                                p.status === "CLOSED" ? "border-destructive/20 bg-destructive/10 text-destructive" : "border-emerald-200 bg-emerald-50 text-emerald-700")}>
                                                {p.status === "CLOSED" ? <Lock className="h-3 w-3" /> : null}
                                                {p.status === "CLOSED" ? "Ditutup" : "Terbuka"}
                                            </span>
                                        </td>
                                        <td className="py-2.5 pr-3 text-xs text-muted-foreground">{p.closed_at ? ParseDate(p.closed_at) : "-"}</td>
                                        <td className="py-2.5 pr-3 text-xs text-muted-foreground">{p.closed_by ?? "-"}</td>
                                        <td className="py-2.5 pl-3 text-right">
                                            {p.status === "CLOSED" && (
                                                <Button variant="outline" size="sm" className="h-7 text-[10px] font-bold py-0 px-2"
                                                    onClick={() => setDetail(p)}>
                                                    <Eye className="h-3.5 w-3.5 mr-1" /> Lihat
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </CardContent>
            </Card>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader><DialogTitle>Tutup Periode {MONTHS[month - 1]} {year}?</DialogTitle></DialogHeader>
                    <div className="py-2 text-sm text-muted-foreground">
                        <p>Lokasi: <span className="font-bold text-foreground">{locationLabel}</span></p>
                        <p className="mt-2">Tindakan ini mengunci stok akhir periode & membuat snapshot. <span className="font-bold text-destructive">Tidak bisa dibatalkan.</span> Stock opname harus sudah selesai (APPROVED) untuk periode ini.</p>
                    </div>
                    <DialogFooter className="mt-2 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={() => setConfirmOpen(false)}>Batal</Button>
                        <Button size="sm" type="button" disabled={close.isPending}
                            className="font-bold bg-destructive hover:bg-destructive/90 text-white" onClick={handleClose}>
                            {close.isPending ? "Menutup..." : "Ya, Tutup Periode"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {detail && (
                <PeriodDetailDialog
                    locationId={locationId}
                    locationLabel={locationLabel}
                    year={detail.year}
                    month={detail.month}
                    onClose={() => setDetail(null)}
                />
            )}
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">{label}</label>
            {children}
        </div>
    );
}
