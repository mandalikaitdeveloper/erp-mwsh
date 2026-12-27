import type { ResponsePurchaseTrackingCardsDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber } from "@/lib/utils";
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
    /** Writes the card filter to the URL. A card that opens `Riwayat` also sends the tab. */
    onSelect: (next: TrackingCardFilter & { tab?: "history" }) => void;
};

/**
 * The seven cards of `PO Terbuka` as filters (BR4, DS-F02). A click sets the filter, a second click on the active card clears
 * it, and `Selesai` opens `Riwayat` with `COMPLETED`. A card with count 0 stays clickable.
 */
export function TrackingOpenCards({ cards, search, onSelect }: TrackingOpenCardsProps) {
    if (cards === undefined) {
        return (
            <div role="status" aria-label="Memuat kartu ringkasan" className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                {CARD_ORDER.map((key) => <Skeleton key={key} className="h-16 w-full" />)}
            </div>
        );
    }
    const active = activeCard(search);
    const cleared: TrackingCardFilter = { tracking_status: undefined, indicator: undefined };
    return (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {CARD_ORDER.map((key) => {
                const pressed = key === active;
                const select = () => {
                    if (key === "completed") return onSelect({ ...cleared, tracking_status: "COMPLETED", tab: "history" });
                    onSelect(pressed ? cleared : { ...cleared, ...CARD_FILTERS[key] });
                };
                return (
                    <Button
                        key={key}
                        type="button"
                        variant="outline"
                        aria-pressed={pressed}
                        aria-label={`${TRACKING_CARD_LABELS[key]} ${formatNumber(cards[key])}`}
                        onClick={select}
                        className={`h-auto flex-col items-start gap-1 p-3 text-left ${pressed ? "border-primary bg-primary/10" : "bg-card"}`}
                    >
                        <span className="text-[10px] font-extrabold uppercase text-muted-foreground">{TRACKING_CARD_LABELS[key]}</span>
                        <span className="text-xl font-bold tabular-nums text-foreground">{formatNumber(cards[key])}</span>
                    </Button>
                );
            })}
        </div>
    );
}
