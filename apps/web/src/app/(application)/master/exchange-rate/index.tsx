import { createFileRoute } from "@tanstack/react-router";
import { ApiClientError } from "@/lib/api";
import { useExchangeRates } from "@/features/master/exchange-rate/use.exchange-rate";
import { exchangeRateQueries } from "@/features/master/exchange-rate/exchange-rate.queries";
import * as exchangeRateService from "@/features/master/exchange-rate/exchange-rate.service";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, RefreshCw, TrendingUp } from "lucide-react";

export const Route = createFileRoute("/(application)/master/exchange-rate/")({
    loader: async ({ context }) => {
        const queryClient = context.queryClient;
        // Cold start: getLatest 503s when the exchangeRateHistory table is empty
        // (worker bootstrap or a prior refresh hasn't populated it yet). Heal by
        // triggering a refresh once so the page renders instead of erroring.
        try {
            return await queryClient.ensureQueryData(exchangeRateQueries.rates());
        } catch (err) {
            if (err instanceof ApiClientError && err.status === 503) {
                const data = await exchangeRateService.refreshRates();
                queryClient.setQueryData(exchangeRateQueries.rates().queryKey, data);
                return data;
            }
            throw err;
        }
    },
    component: ExchangeRatePage,
});

const CURRENCIES: { key: "USD" | "CNY" | "EUR" | "JPY"; label: string; flag: string; name: string }[] = [
    { key: "USD", label: "US Dollar", flag: "🇺🇸", name: "Dolar Amerika" },
    { key: "CNY", label: "Chinese Yuan", flag: "🇨🇳", name: "Yuan Tiongkok" },
    { key: "EUR", label: "Euro", flag: "🇪🇺", name: "Euro" },
    { key: "JPY", label: "Japanese Yen", flag: "🇯🇵", name: "Yen Jepang" },
];

const fmtRate = (n: number) =>
    new Intl.NumberFormat("id-ID", { style: "decimal", maximumFractionDigits: 2 }).format(n);

const fmtDate = (d: Date) =>
    new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    }).format(d) + " WIB";

function ExchangeRatePage() {
    usePageTitle("Kurs Valuta Asing");
    const { rates, isLoading } = useExchangeRates();

    return (
        <div className="flex flex-col gap-6">
            <div className="flex items-start justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Kurs Valuta Asing
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Kurs transaksi BI · refresh otomatis 08:15 WIB hari kerja
                    </p>
                </div>
                {rates && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {rates.stale && (
                            <span className="flex items-center gap-1 px-2 py-0.5 rounded border border-warning/25 bg-warning/10 text-warning font-bold text-[10px] uppercase">
                                <AlertTriangle className="h-3 w-3" />
                                Stale
                            </span>
                        )}
                        <span className="flex items-center gap-1.5 font-medium">
                            <RefreshCw className="h-3 w-3" />
                            {fmtDate(rates.fetched_at)}
                        </span>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {CURRENCIES.map((c) => (
                    <RateCard
                        key={c.key}
                        currency={c}
                        rate={rates?.rates[c.key]}
                        isLoading={isLoading}
                    />
                ))}
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                        <TrendingUp className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                        <div className="text-xs text-muted-foreground space-y-1">
                            <p className="font-semibold text-foreground">Tentang data kurs ini</p>
                            <p>Sumber: <span className="font-mono">Bank Indonesia</span> · Base currency: IDR</p>
                            <p>Kurs digunakan oleh modul Vendor RM untuk konversi harga dari USD / CNY / EUR / JPY ke IDR.</p>
                            {rates?.stale && (
                                <p className="text-warning font-medium">
                                    ⚠ Data bersifat <em>stale</em> — sumber eksternal tidak dapat dijangkau saat refresh terakhir.
                                </p>
                            )}
                        </div>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

function RateCard({
    currency,
    rate,
    isLoading,
}: {
    currency: (typeof CURRENCIES)[number];
    rate: number | undefined;
    isLoading: boolean;
}) {
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardContent className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <span className="text-xl">{currency.flag}</span>
                        <div>
                            <p className="text-xs font-extrabold uppercase tracking-wide text-muted-foreground leading-none">
                                {currency.key}
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{currency.name}</p>
                        </div>
                    </div>
                    <Badge variant="outline" className="text-[10px] font-bold px-1.5 py-0.5 border-primary/30 text-primary">
                        IDR
                    </Badge>
                </div>
                <div>
                    <p className="text-[10px] uppercase font-extrabold text-muted-foreground tracking-wide mb-0.5">
                        1 {currency.key} =
                    </p>
                    {isLoading || rate === undefined ? (
                        <Skeleton className="h-7 w-32" />
                    ) : (
                        <p className="text-2xl font-bold tracking-tight text-foreground font-mono">
                            Rp {fmtRate(rate)}
                        </p>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
