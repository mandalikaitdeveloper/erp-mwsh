import { useEffect, useState } from "react";
import { AlertCircle, Building2, Layers, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Can } from "@/components/auth/can";
import { usePageTitle } from "@/components/providers/page-title";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { QueryOutletSafetyStockDTO } from "@erp/shared/outlet/safety-stock/safety-stock.schema";
import { useOutletSafetyStockDetail, useOutletSafetyStockSummary } from "../use.safety-stock";
import { DEFAULT_SAFETY_STOCK_PREFS, readPreferences, writePreferences, type SafetyStockPrefs } from "../safety-stock-preferences";
import { changeSafetyStockQuery, normalizeSafetyStockSearch, prefsFromQuery, toSearchStrings, resetSafetyStockQuery } from "../safety-stock-state";
import { validPage } from "@/features/outlet/view/view-state";
import { SafetyStockScopePanel } from "./scope-panel";
import { SafetyStockFrame } from "./frame";
import { SafetyStockPending, SafetyStockRouteError } from "./pending";
import { DetailTable, SummaryTable } from "./tables";

export { SafetyStockPending, SafetyStockRouteError };

type Navigate = (search: Record<string, string>, replace?: boolean) => void;
type Tab = "detail" | "summary";

const CANONICAL_KEYS = ["month", "year", "service_level", "status", "include_others", "page", "take", "order"];
const SCOPE_KEYS: Array<keyof QueryOutletSafetyStockDTO> = ["service_level", "status", "category_slug", "include_others"];

// Reads stored preferences after mount only, so server and first client render agree and storage never blocks the page.
export function OutletSafetyStockPage({ search, navigate }: { search: Record<string, unknown>; navigate: Navigate }) {
    const [prefs, setPrefs] = useState<SafetyStockPrefs | null>(null);
    useEffect(() => {
        setPrefs(readPreferences());
    }, []);

    if (!prefs) return <SafetyStockPending />;

    let query: QueryOutletSafetyStockDTO;
    try {
        query = normalizeSafetyStockSearch(search, prefs);
    } catch {
        return (
            <Alert variant="destructive" className="border-destructive/25 bg-destructive/10">
                <AlertCircle className="size-4" />
                <AlertTitle className="text-sm font-semibold">Parameter Tidak Valid</AlertTitle>
                <AlertDescription className="text-xs text-destructive/90">
                    Periode atau filter pada URL tidak dikenali.
                </AlertDescription>
            </Alert>
        );
    }

    return <SafetyStockContent search={search} query={query} navigate={navigate} onPreferencesChange={setPrefs} />;
}

function SafetyStockContent({ search, query, navigate, onPreferencesChange }: { search: Record<string, unknown>; query: QueryOutletSafetyStockDTO; navigate: Navigate; onPreferencesChange: (prefs: SafetyStockPrefs) => void }) {
    usePageTitle("Safety Stock Sales Outlet");
    const [tab, setTab] = useState<Tab>("detail");
    const canonical = toSearchStrings(query);

    // Write the effective scope into the URL so the page, reload and shared links show the same selection.
    useEffect(() => {
        if (CANONICAL_KEYS.some((key) => !(key in search))) navigate(canonical, true);
    }, [search, canonical, navigate]);

    const onChange = (patch: Partial<QueryOutletSafetyStockDTO>) => {
        if (SCOPE_KEYS.some((key) => key in patch)) {
            const prefs = prefsFromQuery({ ...query, ...patch });
            writePreferences(prefs);
            onPreferencesChange(prefs);
        }
        navigate(changeSafetyStockQuery(query, patch));
    };

    const onReset = () => {
        writePreferences(DEFAULT_SAFETY_STOCK_PREFS);
        onPreferencesChange(DEFAULT_SAFETY_STOCK_PREFS);
        navigate(resetSafetyStockQuery(query));
    };

    const detailResult = useOutletSafetyStockDetail(query, tab === "detail");
    const summaryResult = useOutletSafetyStockSummary(query, tab === "summary");
    const activeResult = tab === "detail" ? detailResult : summaryResult;

    return (
        <Can perm={PERMISSIONS.outlet.salesRead}>
            <div className="flex w-full flex-col gap-5">
                {/* Header */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-2xl font-bold tracking-tight text-foreground">
                                Safety Stock Sales Outlet
                            </h1>
                            <Badge
                                variant="outline"
                                className="rounded-full border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground shadow-none"
                            >
                                Simulasi
                            </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Simulasi variasi penjualan mingguan per outlet dan FG. Buffer belum memasukkan lead time atau stok aktual.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-9 border-border font-medium shadow-none"
                            disabled={activeResult.isFetching}
                            onClick={() => void activeResult.refetch()}
                        >
                            <RefreshCw
                                className={cn("mr-2 size-4", activeResult.isFetching && "animate-spin")}
                                aria-hidden
                            />
                            Refresh
                        </Button>
                    </div>
                </div>

                {/* Tabs */}
                <Tabs value={tab} onValueChange={(value) => { setTab(value === "summary" ? "summary" : "detail"); if (query.page !== 1) navigate(changeSafetyStockQuery(query, { page: 1 }), true); }} className="w-full">
                    <TabsList className="h-9 bg-muted/80 p-0.5 border border-border">
                        <TabsTrigger
                            value="detail"
                            className="h-8 px-4 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                        >
                            <Building2 className="mr-1.5 size-3.5" aria-hidden />
                            Detail Outlet
                        </TabsTrigger>
                        <TabsTrigger
                            value="summary"
                            className="h-8 px-4 text-xs font-semibold data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                        >
                            <Layers className="mr-1.5 size-3.5" aria-hidden />
                            Ringkasan Produk
                        </TabsTrigger>
                    </TabsList>
                </Tabs>

                {/* Filters */}
                <SafetyStockScopePanel query={query} onChange={onChange} onReset={onReset} summary={tab === "summary"} />

                {/* Content Section */}
                {tab === "detail" ? (
                    <DetailSection query={query} navigate={navigate} onReset={onReset} result={detailResult} />
                ) : (
                    <SummarySection query={query} navigate={navigate} onReset={onReset} result={summaryResult} />
                )}
            </div>
        </Can>
    );
}

function DetailSection({
    query,
    navigate,
    onReset,
    result,
}: {
    query: QueryOutletSafetyStockDTO;
    navigate: Navigate;
    onReset: () => void;
    result: ReturnType<typeof useOutletSafetyStockDetail>;
}) {
    const data = result.data;
    useEffect(() => {
        if (!data) return;
        const page = validPage(query.page, data.total, query.take);
        if (page !== query.page) navigate(changeSafetyStockQuery(query, { page }), true);
    }, [data, query, navigate]);

    return (
        <SafetyStockFrame
            title="Detail Outlet"
            note="Satu baris per outlet × FG. Minggu Senin–Minggu dimiliki bulan tempat hari Kamisnya jatuh."
            state={result}
            hasData={data?.has_data}
            total={data?.total}
            kpiData={data}
            isSummary={false}
            onReset={onReset}
            excludedProducts={data?.excluded_unknown_products}
            excludedOutlets={data?.excluded_unknown_outlets}
        >
            {data && (
                <DetailTable
                    rows={data.data}
                    weeks={data.weeks}
                    page={query.page}
                    pageSize={query.take}
                    total={data.total}
                    onPageChange={(page) => navigate(changeSafetyStockQuery(query, { page }))}
                    onPageSizeChange={(take) => navigate(changeSafetyStockQuery(query, { take, page: 1 }))}
                />
            )}
        </SafetyStockFrame>
    );
}

function SummarySection({
    query,
    navigate,
    onReset,
    result,
}: {
    query: QueryOutletSafetyStockDTO;
    navigate: Navigate;
    onReset: () => void;
    result: ReturnType<typeof useOutletSafetyStockSummary>;
}) {
    const data = result.data;
    useEffect(() => {
        if (!data) return;
        const page = validPage(query.page, data.total, query.take);
        if (page !== query.page) navigate(changeSafetyStockQuery(query, { page }), true);
    }, [data, query, navigate]);

    return (
        <SafetyStockFrame
            title="Ringkasan Produk"
            note="Mencakup seluruh outlet pada periode ini; filter outlet tidak berlaku pada tab ini."
            state={result}
            hasData={data?.has_data}
            total={data?.total}
            kpiData={data}
            isSummary={true}
            onReset={onReset}
            excludedProducts={data?.excluded_unknown_products}
        >
            {data && (
                <SummaryTable
                    rows={data.data}
                    page={query.page}
                    pageSize={query.take}
                    total={data.total}
                    onPageChange={(page) => navigate(changeSafetyStockQuery(query, { page }))}
                    onPageSizeChange={(take) => navigate(changeSafetyStockQuery(query, { take, page: 1 }))}
                />
            )}
        </SafetyStockFrame>
    );
}
