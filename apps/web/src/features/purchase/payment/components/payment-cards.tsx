import { useId, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";
import type { PurchasePaymentTermStatusDTO } from "@erp/shared/purchase/payment/payment-term-status";
import type {
    PurchasePaymentAmountDTO,
    PurchasePaymentTermAmountDTO,
    ResponsePurchasePaymentSummaryDTO,
} from "@erp/shared/purchase/payment/payment.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrencyAmount, formatIdr } from "@/lib/utils/currency";

type CardConfig = {
    key: keyof Omit<ResponsePurchasePaymentSummaryDTO, "as_of">;
    title: string;
    /** The status that a click opens in the tab `Termin`; `null` = the card does not click; `undefined` = clear the status. */
    status: PurchasePaymentTermStatusDTO | null | undefined;
};

/** The six cards in the order of ui.md → Cards. The totals are information only; the others open the tab `Termin`. */
const CARDS: readonly CardConfig[] = [
    { key: "total_value", title: "Total Purchase Value", status: null },
    { key: "total_paid", title: "Total Dibayar", status: null },
    { key: "outstanding", title: "Outstanding", status: undefined },
    { key: "due_today", title: "Jatuh Tempo Hari Ini", status: "DUE_TODAY" },
    { key: "upcoming", title: "Segera Jatuh Tempo", status: "UPCOMING" },
    { key: "overdue", title: "Lewat Jatuh Tempo", status: "OVERDUE" },
];

const hasTermCount = (value: PurchasePaymentAmountDTO | PurchasePaymentTermAmountDTO): value is PurchasePaymentTermAmountDTO => "term_count" in value;

/** One line per currency, never added (BR6), then the muted equivalent at the locked rates. A card with no value shows Rp0. */
function CardBody({ card, value, currencies }: {
    card: CardConfig;
    value: PurchasePaymentAmountDTO | PurchasePaymentTermAmountDTO;
    currencies: string[];
}) {
    const tone = card.status === "OVERDUE" ? "text-destructive" : card.status ? "text-warning" : "text-primary";
    return (
        <span className="flex w-full min-w-0 flex-col gap-1 tabular-nums [overflow-wrap:anywhere]">
            <span className="mb-1 flex items-center justify-between gap-1 text-xs font-semibold">
                <span data-card-title>{card.title}</span>
                {card.status !== null && <ChevronRight className={tone} aria-hidden="true" />}
            </span>
            {value.lines.length === 0 ? (
                <span className="text-right text-sm font-semibold">Rp0</span>
            ) : currencies.map((currency) => {
                const line = value.lines.find((entry) => entry.currency === currency);
                if (!line) return <span key={currency} className="h-5 max-sm:hidden" aria-hidden="true" />;
                return (
                    <span key={currency} className="flex items-baseline justify-between gap-1">
                        <span className="text-[11px] font-medium text-muted-foreground">{currency}</span>
                        <span className="text-right text-sm font-semibold">{formatCurrencyAmount(line.amount, line.currency)}</span>
                    </span>
                );
            })}
            <span className="mt-1 border-t pt-1.5 @min-[71rem]:@max-[82rem]:whitespace-pre-line text-right text-[11px] font-normal text-muted-foreground">Ekuivalen IDR{"\n"}{formatIdr(value.amount_idr)}</span>
            {hasTermCount(value) && <span className={`text-right text-xs font-semibold ${tone}`}>{value.term_count} termin</span>}
        </span>
    );
}

export type PaymentCardsProps = {
    activeStatus?: PurchasePaymentTermStatusDTO;
    summary: ResponsePurchasePaymentSummaryDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    /** A click on Outstanding passes `undefined` (clear the status); a status card passes its status. */
    onSelectStatus: (status: PurchasePaymentTermStatusDTO | undefined) => void;
};

/** Summary cards of the page. They read the server summary over every filtered row, never the loaded rows (BR23). */
export function PaymentCards({ activeStatus, summary, isLoading, isError, onRetry, onSelectStatus }: PaymentCardsProps) {
    const [expanded, setExpanded] = useState(false);
    const panelId = useId();
    if (isLoading && summary === undefined) {
        return (
            <div role="status" aria-label="Memuat ringkasan pembayaran" className="grid grid-cols-3 gap-2 max-sm:[&>*:not(:first-child)]:hidden max-sm:grid-cols-1 xl:grid-cols-6">
                {CARDS.map((card) => <Skeleton key={card.key} className="h-28 w-full max-sm:h-11" />)}
            </div>
        );
    }
    if (summary === undefined) {
        if (!isError) return null;
        return (
            <Alert variant="destructive" className="flex items-center justify-between gap-3">
                <AlertDescription>Ringkasan pembayaran gagal dimuat.</AlertDescription>
                <Button variant="outline" size="sm" onClick={onRetry}><RefreshCw className="size-4" aria-hidden="true" />Muat Ulang</Button>
            </Alert>
        );
    }
    const currencies = Array.from(new Set(CARDS.flatMap(({ key }) => summary[key].lines.map((line) => line.currency))));
    return (
        <div className="@container min-w-0">
            <Button variant="outline" className="h-11 w-full justify-between bg-card text-xs sm:hidden" aria-controls={panelId} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                Ringkasan pembayaran
                <ChevronDown className={expanded ? "rotate-180" : ""} aria-hidden="true" />
            </Button>
            <div id={panelId} className={`${expanded ? "grid" : "hidden"} gap-2 max-sm:mt-2 sm:grid sm:grid-cols-3 @min-[71rem]:grid-cols-6`}>
                {CARDS.map((card) => {
                    const body = <CardBody card={card} value={summary[card.key]} currencies={currencies} />;
                    const { status } = card;
                    const active = status !== undefined && status === activeStatus;
                    return (
                        <Card key={card.key} data-card className={`min-w-0 gap-0 py-0 shadow-none ${active ? "border-primary ring-1 ring-primary" : ""}`}>
                            {status === null ? (
                                <div className="p-3">{body}</div>
                            ) : (
                                <Button variant="ghost" aria-current={active || undefined} className="h-full w-full items-start whitespace-normal rounded-md p-3 text-left" onClick={() => onSelectStatus(status)}>
                                    {body}
                                </Button>
                            )}
                        </Card>
                    );
                })}
            </div>
        </div>
    );
}
