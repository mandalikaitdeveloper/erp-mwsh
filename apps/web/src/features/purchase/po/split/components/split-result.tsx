import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { ResponseSplitPreviewDTO } from "@erp/shared/purchase/po/split/split.schema";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import { formatQuantityWithUnit } from "@/lib/utils";
import { PoPriorityBadge } from "@/features/purchase/po/components/po-priority-badge";
import { PoSourceBadge } from "@/features/purchase/po/components/po-source-badge";

type PoLine = NonNullable<ResponsePurchaseOrderDTO["items"]>[number];

/** "Hasil": one row per resulting draft of the preview (the origin, then "Draft baru <n>"). */
export function SplitResultList({ drafts, currency }: { drafts: ResponseSplitPreviewDTO["drafts"]; currency: ResponsePurchaseOrderDTO["currency"] }) {
    if (drafts.length === 0) return <p className="text-sm text-muted-foreground">Belum ada hasil.</p>;
    return (
        <ul className="flex flex-col gap-2">
            {drafts.map((draft) => (
                <li key={draft.slug ?? draft.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2 text-sm">
                    <span className="font-medium">{draft.label}</span>
                    <span className="text-muted-foreground">{draft.item_count} baris</span>
                    <span className="tabular-nums">{formatCurrencyAmount(draft.total_amount, currency)}</span>
                    <PoPriorityBadge summary={draft.priority_summary} />
                    <PoSourceBadge source={draft.source} />
                </li>
            ))}
        </ul>
    );
}

function PriorityColumn({ label, lines, priorityOf }: { label: string; lines: readonly PoLine[]; priorityOf: (line: PoLine) => "PRIORITY" | "NON_PRIORITY" }) {
    return (
        <section aria-label={label} className="flex flex-1 flex-col gap-2 rounded-md border border-border p-3">
            <h2 className="text-sm font-semibold">{label}</h2>
            {lines.length === 0 ? <p className="text-sm text-muted-foreground">Tidak ada baris.</p> : (
                <ul className="flex flex-col gap-1.5">
                    {lines.map((line) => (
                        <li key={line.slug} className="flex flex-wrap items-center gap-2 text-sm">
                            <span>{line.item.sku} · {line.item.name}</span>
                            <span className="tabular-nums text-muted-foreground">{formatQuantityWithUnit(line.ordered_qty, line.unit.name)}</span>
                            <PoPriorityBadge summary={priorityOf(line)} />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

/** Pisah Priority (BR13): read only. The origin keeps the PRIORITY lines; "Draft baru 1" takes the NON_PRIORITY lines. */
export function SplitPriorityResult({ po }: { po: ResponsePurchaseOrderDTO }) {
    const priorityOf = (line: PoLine) => po.line_details?.[line.slug]?.priority ?? "PRIORITY";
    const lines = po.items ?? [];
    return (
        <div className="grid gap-3 md:grid-cols-2">
            <PriorityColumn label="Draft asal" lines={lines.filter((line) => priorityOf(line) === "PRIORITY")} priorityOf={priorityOf} />
            <PriorityColumn label="Draft baru 1" lines={lines.filter((line) => priorityOf(line) === "NON_PRIORITY")} priorityOf={priorityOf} />
        </div>
    );
}
