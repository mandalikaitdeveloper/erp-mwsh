import { useMemo, useRef } from "react";
import { AlertTriangle, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { PAYMENT_FLAG_MISSING_INVOICE, PAYMENT_TONE_CLASSES } from "@/features/purchase/payment/payment.labels";
import { LoadMoreStatus } from "@/components/ui/table/load-more-status";
import { useLoadMoreSentinel } from "@/components/ui/table/use-load-more-sentinel";
import { cn, formatQuantity, formatQuantityWithUnit, formatSignedQuantity, formatWib } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/utils/currency";
import type { NotificationReceiveDifferenceDTO, ResponseNotificationDTO } from "@erp/shared/me/notification/notification.schema";
import { useNotificationList } from "../use.notification";

interface NotificationListProps {
    onSelect: (row: ResponseNotificationDTO) => void;
}

/** Stage of a reminder from its offset to the due date: H-7, H-3, H-1, the due day, then the days overdue (payment BR13). */
function reminderStageOf(offsetDays: number): string {
    if (offsetDays < 0) return `H-${-offsetDays}`;
    return offsetDays === 0 ? "Jatuh tempo hari ini" : `Lewat jatuh tempo ${offsetDays} hari`;
}

/** The second line of a row. A payment shows its amount; a count difference shows its transport and item, and no amount (lot-inspection BR34). */
function detailOf({ po, payment, count_difference: difference, receive_difference: received, payment_term_reminder: reminder, recommendation_unit: unit, created_at }: ResponseNotificationDTO): string {
    const parts = [
        reminder && reminderStageOf(reminder.offset_days),
        po.po_number ?? "-",
        // The two Recommendation revision types name the unit (transaction-control ui.md → Bell popover).
        unit?.label,
        reminder && `Termin ${reminder.term_number}`,
        reminder && reminder.due_date.split("-").reverse().join("/"),
        reminder && formatCurrencyAmount(reminder.remaining_amount, reminder.currency),
        payment && formatCurrencyAmount(payment.amount, payment.currency),
        difference?.transport_method,
        received?.transport_method,
        received?.shipment_reference,
        difference && `${difference.item_name} ${formatSignedQuantity(difference.difference_qty, difference.unit)}`,
        formatWib(created_at),
    ];
    return parts.filter(Boolean).join(" · ");
}

/**
 * One line per differing item of a receive (receive-quantity-difference BR4, BR8): "<item> 100 → 125 kg", or
 * "<item> tidak datang (dikirim 100 kg)". Without a shipment the reference is the allocation ("dialokasikan").
 */
function receiveLinesOf({ shipment_slug, items }: NotificationReceiveDifferenceDTO): string[] {
    const basis = shipment_slug === null ? "dialokasikan" : "dikirim";
    return items.map((item) => (item.is_absent
        ? `${item.item_name} tidak datang (${basis} ${formatQuantityWithUnit(item.reference_qty, item.unit)})`
        : `${item.item_name} ${formatQuantity(item.reference_qty)} → ${formatQuantityWithUnit(item.received_qty, item.unit)}`));
}

/** Popover body: loading, error, empty, and the infinite list (ui.md → Popover Notifikasi). */
export function NotificationList({ onSelect }: NotificationListProps) {
    const { data, isLoading, isError, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useNotificationList();
    const scrollRef = useRef<HTMLDivElement>(null);
    const sentinelRef = useRef<HTMLDivElement>(null);
    const rows = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const total = data?.pages[0]?.total ?? 0;

    useLoadMoreSentinel({
        sentinelRef,
        rootRef: scrollRef,
        enabled: hasNextPage && !isFetchingNextPage,
        loadedCount: rows.length,
        onLoadMore: () => void fetchNextPage(),
    });

    if (isLoading && rows.length === 0) {
        return (
            <div data-testid="notification-skeleton" className="space-y-3 p-3">
                {[0, 1, 2].map((index) => (
                    <Skeleton key={index} className="h-10 w-full" />
                ))}
            </div>
        );
    }

    if (isError && rows.length === 0) {
        return (
            <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
                <AlertTriangle className="size-6 text-destructive" aria-hidden />
                <p className="text-sm font-semibold">Notifikasi gagal dimuat.</p>
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    Coba lagi
                </Button>
            </div>
        );
    }

    if (rows.length === 0) {
        return (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                <BellOff className="size-6 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">Belum ada notifikasi.</p>
            </div>
        );
    }

    return (
        <div ref={scrollRef} className="max-h-96 overflow-y-auto">
            <ul className="divide-y divide-border">
                {rows.map((row) => {
                    const unread = row.read_at === null;
                    return (
                        <li key={row.slug}>
                            <Button
                                type="button"
                                variant="ghost"
                                onClick={() => onSelect(row)}
                                className="h-auto w-full items-start justify-start gap-2 whitespace-normal rounded-none px-3 py-2.5 text-left"
                            >
                                <span className="mt-1.5 flex size-2 shrink-0">
                                    {unread && (
                                        <span
                                            data-testid="notification-unread-dot"
                                            aria-hidden="true"
                                            className="size-2 rounded-full bg-primary"
                                        />
                                    )}
                                </span>
                                <span className="flex min-w-0 flex-col gap-0.5">
                                    {unread && <span className="sr-only">Belum dibaca</span>}
                                    <span className={cn("text-sm", unread ? "font-medium text-foreground" : "font-normal text-muted-foreground")}>
                                        {row.message}
                                    </span>
                                    <span className="text-xs font-normal text-muted-foreground">
                                        {detailOf(row)}
                                    </span>
                                    {/* The flag of the term at the time of the job run (purchase-payment BR21); color is never the only signal. */}
                                    {row.payment_term_reminder?.missing_invoice && (
                                        <StatusPill className={cn("w-fit", PAYMENT_TONE_CLASSES.warning)}>{PAYMENT_FLAG_MISSING_INVOICE}</StatusPill>
                                    )}
                                    {/* One text block, one line per item: the lines need no key of their own (FT08). */}
                                    {row.receive_difference && (
                                        <span data-receive-items className="whitespace-pre-line text-xs font-normal text-muted-foreground">
                                            {receiveLinesOf(row.receive_difference).join("\n")}
                                        </span>
                                    )}
                                </span>
                            </Button>
                        </li>
                    );
                })}
            </ul>
            <LoadMoreStatus
                loaded={rows.length}
                total={total}
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                onLoadMore={() => void fetchNextPage()}
                sentinelRef={sentinelRef}
            />
        </div>
    );
}
