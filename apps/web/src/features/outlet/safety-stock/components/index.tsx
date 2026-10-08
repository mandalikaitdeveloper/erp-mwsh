import { useEffect, useState, type ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOutletSafetyStockDetail, useOutletSafetyStockSummary } from "../use.safety-stock";
import { DEFAULT_SAFETY_STOCK_PREFS, readPreferences, writePreferences, type SafetyStockPrefs } from "../safety-stock-preferences";
import { changeSafetyStockQuery, normalizeSafetyStockSearch, prefsFromQuery, toSearchStrings } from "../safety-stock-state";
import { validPage } from "../../view/view-state";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { formatNumber } from "../format";
import { SafetyStockScopePanel } from "./scope-panel";
import { DetailTable, SummaryTable } from "./tables";

type Navigate = (search: Record<string, string>, replace?: boolean) => void;
type Tab = "detail" | "summary";

const CANONICAL_KEYS = ["month", "year", "service_level", "status", "include_others", "page", "take", "order"];
const SCOPE_KEYS: Array<keyof QueryOutletSafetyStockDTO> = ["service_level", "status", "category_slug", "include_others"];
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : "Gagal memuat data Safety Stock.");

export function SafetyStockPending() {
    return <div className="grid gap-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>;
}

export function SafetyStockRouteError({ error, reset }: { error: unknown; reset: () => void }) {
    return (
        <Alert variant="destructive">
            <AlertTitle>Safety Stock gagal dimuat</AlertTitle>
            <AlertDescription className="flex flex-col gap-3">
                <span>{messageOf(error)}</span>
                <Button variant="outline" className="w-fit" onClick={reset}>Coba lagi</Button>
            </AlertDescription>
        </Alert>
    );
}

// Reads stored preferences after mount only, so server and first client render agree and storage never blocks the page.
export function OutletSafetyStockPage({ search, navigate }: { search: Record<string, unknown>; navigate: Navigate }) {
    const [prefs, setPrefs] = useState<SafetyStockPrefs | null>(null);
    useEffect(() => { setPrefs(readPreferences()); }, []);
    if (!prefs) return <SafetyStockPending />;
    let query: QueryOutletSafetyStockDTO;
    try {
        query = normalizeSafetyStockSearch(search, prefs);
    } catch {
        return <Alert variant="destructive"><AlertTitle>Parameter tidak valid</AlertTitle><AlertDescription>Periode atau filter pada URL tidak dikenali.</AlertDescription></Alert>;
    }
    return <SafetyStockContent search={search} query={query} navigate={navigate} />;
}

function SafetyStockContent({ search, query, navigate }: { search: Record<string, unknown>; query: QueryOutletSafetyStockDTO; navigate: Navigate }) {
    const [tab, setTab] = useState<Tab>("detail");
    const canonical = toSearchStrings(query);
    // Write the effective scope into the URL so the page, reload and shared links show the same selection.
    useEffect(() => {
        if (CANONICAL_KEYS.some((key) => !(key in search))) navigate(canonical, true);
    }, [search, canonical, navigate]);

    const onChange = (patch: Partial<QueryOutletSafetyStockDTO>) => {
        if (SCOPE_KEYS.some((key) => key in patch)) writePreferences(prefsFromQuery({ ...query, ...patch }));
        navigate(changeSafetyStockQuery(query, patch));
    };
    const onReset = () => {
        writePreferences(DEFAULT_SAFETY_STOCK_PREFS);
        navigate(toSearchStrings(normalizeSafetyStockSearch({}, DEFAULT_SAFETY_STOCK_PREFS)));
    };

    return (
        <div className="flex flex-col gap-5">
            <header>
                <h1 className="text-2xl font-bold tracking-tight">Safety Stock Sales Outlet</h1>
                <p className="text-sm text-muted-foreground">
                    Simulasi variasi penjualan mingguan per outlet dan FG. Belum memasukkan lead time atau stok aktual; buffer bukan jaminan tingkat layanan.
                </p>
            </header>
            <Tabs value={tab} onValueChange={(value) => setTab(value === "summary" ? "summary" : "detail")}>
                <TabsList>
                    <TabsTrigger value="detail">Detail Outlet</TabsTrigger>
                    <TabsTrigger value="summary">Ringkasan Produk</TabsTrigger>
                </TabsList>
            </Tabs>
            <SafetyStockScopePanel query={query} onChange={onChange} onReset={onReset} summary={tab === "summary"} />
            {tab === "detail"
                ? <DetailSection query={query} navigate={navigate} />
                : <SummarySection query={query} navigate={navigate} />}
        </div>
    );
}

function DetailSection({ query, navigate }: { query: QueryOutletSafetyStockDTO; navigate: Navigate }) {
    const result = useOutletSafetyStockDetail(query);
    const data = result.data;
    useEffect(() => {
        if (!data) return;
        const page = validPage(query.page, data.total, query.take);
        if (page !== query.page) navigate(changeSafetyStockQuery(query, { page }), true);
    }, [data, query, navigate]);
    return (
        <Frame title="Detail Outlet" note="Satu baris per outlet × FG. Minggu Senin–Minggu dimiliki bulan tempat hari Kamisnya jatuh." query={query} navigate={navigate}
            state={result} hasData={data?.has_data} rows={data?.data.length} total={data?.total}>
            {data && data.data.length > 0 && <DetailTable rows={data.data} weeks={data.weeks} />}
            {data && <Reconciliation reconciliation={data.reconciliation} excludedProducts={data.excluded_unknown_products} excludedOutlets={data.excluded_unknown_outlets} />}
        </Frame>
    );
}

function SummarySection({ query, navigate }: { query: QueryOutletSafetyStockDTO; navigate: Navigate }) {
    const result = useOutletSafetyStockSummary(query);
    const data = result.data;
    useEffect(() => {
        if (!data) return;
        const page = validPage(query.page, data.total, query.take);
        if (page !== query.page) navigate(changeSafetyStockQuery(query, { page }), true);
    }, [data, query, navigate]);
    return (
        <Frame title="Ringkasan Produk" note="Mencakup seluruh outlet pada periode ini; filter outlet tidak berlaku pada tab ini." query={query} navigate={navigate}
            state={result} hasData={data?.has_data} rows={data?.data.length} total={data?.total}>
            {data && data.data.length > 0 && <SummaryTable rows={data.data} />}
            {data && <Reconciliation reconciliation={data.reconciliation} excludedProducts={data.excluded_unknown_products} />}
        </Frame>
    );
}

type FrameState = { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown; isFetching: boolean };
function Frame({ title, note, query, navigate, state, hasData, rows, total, children }: {
    title: string; note: string; query: QueryOutletSafetyStockDTO; navigate: Navigate; state: FrameState;
    hasData: boolean | undefined; rows: number | undefined; total: number | undefined; children: ReactNode;
}) {
    return (
        <Card>
            <CardHeader className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{note}</p>
            </CardHeader>
            <CardContent className="grid gap-4">
                {state.isPending && <SafetyStockPending />}
                {state.isError && (
                    <Alert variant="destructive">
                        <AlertTitle>Data gagal dimuat</AlertTitle>
                        <AlertDescription className="flex flex-col gap-3">
                            <span>{messageOf(state.error)}</span>
                            <Button variant="outline" className="w-fit" onClick={() => void state.refetch()} disabled={state.isFetching}>Coba lagi</Button>
                        </AlertDescription>
                    </Alert>
                )}
                {!state.isPending && !state.isError && hasData === false && (
                    <Alert><AlertTitle>Belum ada data penjualan</AlertTitle><AlertDescription>Unggah Sales bulan ini di halaman Upload Sales.</AlertDescription></Alert>
                )}
                {!state.isPending && !state.isError && hasData && rows === 0 && (
                    <Alert><AlertTitle>Tidak ada hasil</AlertTitle><AlertDescription>Tidak ada pasangan yang cocok dengan filter ini.</AlertDescription></Alert>
                )}
                {!state.isPending && !state.isError && hasData && children}
                {hasData && rows !== undefined && rows > 0 && total !== undefined && (
                    <Pager query={query} total={total} navigate={navigate} />
                )}
            </CardContent>
        </Card>
    );
}

function Pager({ query, total, navigate }: { query: QueryOutletSafetyStockDTO; total: number; navigate: Navigate }) {
    const pages = Math.max(1, Math.ceil(total / query.take));
    return (
        <nav aria-label="Halaman" className="flex items-center justify-between gap-3 text-sm">
            <span>Halaman {query.page} dari {pages} · {formatNumber(total)} baris</span>
            <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={query.page <= 1} onClick={() => navigate(changeSafetyStockQuery(query, { page: query.page - 1 }))}>Sebelumnya</Button>
                <Button variant="outline" size="sm" disabled={query.page >= pages} onClick={() => navigate(changeSafetyStockQuery(query, { page: query.page + 1 }))}>Berikutnya</Button>
            </div>
        </nav>
    );
}

function Reconciliation({ reconciliation, excludedProducts, excludedOutlets }: {
    reconciliation: { calendar_month_sales: number; counted_week_sales: number; delta: number };
    excludedProducts: number; excludedOutlets?: number;
}) {
    return (
        <section aria-label="Rekonsiliasi" className="grid gap-2 rounded-xl bg-muted/40 p-4 text-sm">
            <div className="flex flex-wrap gap-x-6 gap-y-1">
                <span>Penjualan kalender bulan: <strong className="tabular-nums">{formatNumber(reconciliation.calendar_month_sales)}</strong></span>
                <span>Penjualan dalam minggu terhitung: <strong className="tabular-nums">{formatNumber(reconciliation.counted_week_sales)}</strong></span>
                <span>Selisih: <strong className="tabular-nums">{formatNumber(reconciliation.delta)}</strong></span>
            </div>
            <p className="text-muted-foreground">
                Selisih wajar terjadi pada minggu batas: tanggal akhir bulan yang termasuk minggu bulan berikutnya dihitung di bulan tersebut.
            </p>
            {(excludedProducts > 0 || (excludedOutlets ?? 0) > 0) && (
                <p className="text-muted-foreground">
                    Dikecualikan karena tidak ada di master atau sudah dihapus: {excludedProducts} FG{excludedOutlets !== undefined ? `, ${excludedOutlets} outlet` : ""}.
                </p>
            )}
        </section>
    );
}
