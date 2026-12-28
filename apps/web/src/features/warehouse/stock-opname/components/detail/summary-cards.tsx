import { AlertTriangle, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { formatNumber, formatQuantity, formatWib } from "@/lib/utils";
import type {
    StockOpnameDecisionDTO,
    StockOpnameSummaryDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

interface Props {
    showReturnAlert: boolean;
    latestReturnDecision?: StockOpnameDecisionDTO;
    uncountedAlert: { message: string; items: string[] } | null;
    isStarted: boolean;
    showResults: boolean;
    summary: StockOpnameSummaryDTO;
}

export function StockOpnameDetailSummary({
    showReturnAlert,
    latestReturnDecision,
    uncountedAlert,
    isStarted,
    showResults,
    summary,
}: Props) {
    // The server sends extreme_count only once the result is visible (BR10); an older payload without it shows no card.
    const showExtreme = showResults && summary.extreme_count != null;
    return (
        <>
            {showReturnAlert && latestReturnDecision && (
                <Alert>
                    <Info className="h-4 w-4" aria-hidden="true" />
                    <AlertTitle>Dikembalikan</AlertTitle>
                    <AlertDescription className="flex flex-col gap-1">
                        <span>{latestReturnDecision.note ?? "Perlu hitung ulang."}</span>
                        <span className="text-xs text-muted-foreground">
                            Oleh {latestReturnDecision.decided_by.name} · {formatWib(latestReturnDecision.decided_at)}
                        </span>
                    </AlertDescription>
                </Alert>
            )}

            {uncountedAlert && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertTitle>Item belum dihitung</AlertTitle>
                    <AlertDescription className="flex flex-col gap-1">
                        <span>{uncountedAlert.message}</span>
                        {uncountedAlert.items.length > 0 && (
                            <ul className="list-disc pl-4 text-xs">
                                {uncountedAlert.items.map((entry) => (
                                    <li key={entry}>{entry}</li>
                                ))}
                            </ul>
                        )}
                    </AlertDescription>
                </Alert>
            )}

            {isStarted && (
                <div className={showExtreme ? "grid grid-cols-2 gap-4 md:grid-cols-5" : "grid grid-cols-2 gap-4 md:grid-cols-4"}>
                    <Card className="rounded-md border-border shadow-none">
                        <CardContent className="p-4">
                            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                Item
                            </p>
                            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                                {formatNumber(summary.item_count)}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="rounded-md border-border shadow-none">
                        <CardContent className="p-4">
                            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                Sudah dihitung
                            </p>
                            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                                {formatNumber(summary.counted_count)}
                            </p>
                        </CardContent>
                    </Card>
                    {showResults && (
                        <>
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="p-4">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                        Di luar toleransi
                                    </p>
                                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-destructive">
                                        {formatNumber(summary.outside_count)}
                                    </p>
                                </CardContent>
                            </Card>
                            <Card className="rounded-md border-border shadow-none">
                                <CardContent className="p-4">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                        Akurasi
                                    </p>
                                    <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                                        {summary.accuracy_pct !== null
                                            ? `${formatQuantity(summary.accuracy_pct, 2)} %`
                                            : "—"}
                                    </p>
                                </CardContent>
                            </Card>
                            {showExtreme && (
                                <Card className="rounded-md border-border shadow-none">
                                    <CardContent className="p-4">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                                            Selisih ekstrem
                                        </p>
                                        <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-destructive">
                                            {formatNumber(summary.extreme_count)}
                                        </p>
                                    </CardContent>
                                </Card>
                            )}
                        </>
                    )}
                </div>
            )}
        </>
    );
}
