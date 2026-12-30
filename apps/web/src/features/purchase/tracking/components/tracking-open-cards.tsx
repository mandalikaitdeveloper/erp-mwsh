import { useEffect, useRef } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import type { ResponsePurchaseTrackingCardsDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatNumber } from "@/lib/utils";
import type { TrackingListSearch } from "../tracking-search";
import { TRACKING_CARD_LABELS } from "../tracking.labels";

type CardKey = keyof typeof TRACKING_CARD_LABELS;
export type TrackingCardFilter = Pick<TrackingListSearch, "tracking_status" | "indicator">;

/** The filter a card sends (BR4). `open` clears it; `completed` is handled by the caller (it opens `Riwayat`). */
const CARD_FILTERS: Record<Exclude<CardKey, "completed">, TrackingCardFilter> = {
    open: {},
    waiting_shipment: { tracking_status: "WAITING_SHIPMENT" },
    in_transit: { tracking_status: "IN_TRANSIT" },
    upcoming_eta: { indicator: "UPCOMING_ETA" },
    overdue: { indicator: "OVERDUE" },
    partially_received: { tracking_status: "PARTIALLY_RECEIVED" },
};

const CARD_ORDER = Object.keys(TRACKING_CARD_LABELS) as CardKey[];

const NARROW_ORDER: CardKey[] = ["open", "overdue", ...CARD_ORDER.filter((key) => key !== "open" && key !== "overdue")];

const STRIP = "grid grid-flow-col auto-cols-[minmax(8rem,1fr)] gap-2 overflow-x-auto bg-card px-3 pt-3 pb-0.5 max-lg:auto-cols-[min(9.5rem,48%)] max-lg:snap-x max-lg:scroll-px-3 lg:gap-1.5 min-[90rem]:gap-2";
const COUNT_COLORS: Partial<Record<CardKey, string>> = {
    upcoming_eta: "text-warning",
    overdue: "text-destructive",
    completed: "text-success",
};

/** The card the URL filter selects. No filter selects `Total PO Terbuka`. */
function activeCard(search: TrackingListSearch): CardKey {
    const filtered = (Object.keys(CARD_FILTERS) as Exclude<CardKey, "completed">[]).filter((key) => key !== "open");
    const match = filtered.find((key) => {
        const filter = CARD_FILTERS[key];
        return search.indicator ? filter.indicator === search.indicator : filter.tracking_status !== undefined && filter.tracking_status === search.tracking_status;
    });
    return match ?? "open";
}

export type TrackingOpenCardsProps = {
    /** Counts of the first page; `undefined` while they load. */
    cards: ResponsePurchaseTrackingCardsDTO | undefined;
    search: TrackingListSearch;
    narrow: boolean;
    /** Writes the card filter to the URL. A card that opens `Riwayat` also sends the tab. */
    onSelect: (next: TrackingCardFilter & { tab?: "history" }) => void;
};

/**
 * The seven cards of `PO Terbuka` as filters (BR4, DS-F02). A click sets the filter, a second click on the active card clears
 * it, and `Selesai` opens `Riwayat` with `COMPLETED`. A card with count 0 stays clickable.
 */
export function TrackingOpenCards({ cards, search, onSelect, narrow }: TrackingOpenCardsProps) {
    const order = narrow ? NARROW_ORDER : CARD_ORDER;
    const active = activeCard(search);
    const selection = useRef<HTMLButtonElement>(null);
    const loading = cards === undefined;
    useEffect(() => {
        const button = selection.current;
        const strip = button?.parentElement;
        if (!button || !strip || strip.scrollWidth <= strip.clientWidth) return;
        const rect = button.getBoundingClientRect();
        const bounds = strip.getBoundingClientRect();
        if (rect.left < bounds.left || rect.right > bounds.right) {
            strip.scrollLeft += rect.left - bounds.left - 12;
        }
    }, [active, loading, narrow]);
    if (cards === undefined) {
        return (
            <div role="status" aria-label="Memuat kartu ringkasan" className={STRIP}>
                {order.map((key) => <Skeleton key={key} className="h-16 w-full" />)}
            </div>
        );
    }
    const cleared: TrackingCardFilter = { tracking_status: undefined, indicator: undefined };
    return (
        <div role="group" aria-label="Ringkasan PO terbuka" className={STRIP}>
            {order.map((key) => {
                const pressed = key === active;
                const select = () => {
                    if (key === "completed") return onSelect({ ...cleared, tracking_status: "COMPLETED", tab: "history" });
                    onSelect(pressed ? cleared : { ...cleared, ...CARD_FILTERS[key] });
                };
                return (
                    <Button
                        key={key}
                        ref={pressed ? selection : undefined}
                        type="button"
                        variant="outline"
                        aria-pressed={pressed}
                        aria-label={`${TRACKING_CARD_LABELS[key]} ${formatNumber(cards[key])}`}
                        onClick={select}
                        className={cn(
                            "h-auto min-h-16 min-w-0 snap-start flex-col items-start gap-0.5 whitespace-normal rounded-md px-2 py-2 text-left shadow-none focus-visible:ring-inset focus-visible:ring-2 focus-visible:ring-ring max-[23rem]:px-1 lg:px-1.5 min-[90rem]:px-2.5",
                            pressed ? "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" : "bg-card text-muted-foreground",
                        )}
                    >
                        <span className="text-[11px] font-medium leading-4 max-[23rem]:text-[10px] max-[23rem]:tracking-tight lg:max-[90rem]:text-[10px] lg:max-[90rem]:tracking-tight">{TRACKING_CARD_LABELS[key]}</span>
                        <span className="flex w-full items-center justify-between gap-1">
                            <span className={cn("text-xl font-bold leading-6 tabular-nums [overflow-wrap:anywhere]", !pressed && (COUNT_COLORS[key] ?? "text-foreground"))}>
                                {formatNumber(cards[key])}
                            </span>
                            {pressed ? <Check aria-hidden /> : key === "completed" && <ArrowUpRight aria-hidden />}
                        </span>
                    </Button>
                );
            })}
        </div>
    );
}
