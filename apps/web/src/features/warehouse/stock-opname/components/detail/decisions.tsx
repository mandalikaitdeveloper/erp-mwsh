import { History } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn, formatWib } from "@/lib/utils";
import type { StockOpnameDecisionDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { STOCK_OPNAME_DECISION_LABELS } from "@/features/warehouse/stock-opname/stock-opname.labels";

interface Props {
    decisions: readonly StockOpnameDecisionDTO[];
}

export function StockOpnameDecisions({ decisions }: Props) {
    return (
        <Card className="rounded-md border-border shadow-none">
            <CardHeader className="border-b border-border p-4 md:p-6">
                <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-foreground">
                    <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    Riwayat keputusan ({decisions.length})
                </h2>
            </CardHeader>
            <CardContent className="p-4 md:p-6">
                {decisions.length === 0 ? (
                    <p className="text-xs font-medium text-muted-foreground">
                        Belum ada keputusan pada stock opname ini.
                    </p>
                ) : (
                    <ul className="flex flex-col gap-3">
                        {decisions.map((decision, idx) => (
                            <li
                                key={`${decision.round}-${decision.type}-${idx}`}
                                className="flex flex-col gap-1.5 rounded-md border border-border p-3"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span
                                            className={cn(
                                                "inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest",
                                                decision.type === "APPROVE"
                                                    ? "border-success/25 bg-success/10 text-success"
                                                    : "border-warning/25 bg-warning/10 text-warning",
                                            )}
                                        >
                                            {STOCK_OPNAME_DECISION_LABELS[decision.type]}
                                        </span>
                                        <span className="text-xs font-bold text-foreground">
                                            {decision.decided_by.name}
                                        </span>
                                        <span className="text-[11px] text-muted-foreground">
                                            Putaran {decision.round}
                                        </span>
                                    </div>
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                        {formatWib(decision.decided_at)}
                                    </span>
                                </div>
                                {decision.note && (
                                    <p className="text-xs text-foreground">{decision.note}</p>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
}
