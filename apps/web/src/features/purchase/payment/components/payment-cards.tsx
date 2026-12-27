import { RefreshCw } from "lucide-react";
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
function CardBody({ title, value }: { title: string; value: PurchasePaymentAmountDTO | PurchasePaymentTermAmountDTO }) {
    return (
        <div className="flex flex-col gap-1">
            <p data-card-title className="text-[10px] font-extrabold uppercase text-muted-foreground">{title}</p>
            {value.lines.length === 0 ? (
                <p className="text-lg font-bold tabular-nums text-foreground">Rp0</p>
            ) : (
                value.lines.map((line) => (
                    <p key={line.currency} className="text-lg font-bold tabular-nums text-foreground">{formatCurrencyAmount(line.amount, line.currency)}</p>
                ))
            )}
            <p className="text-xs tabular-nums text-muted-foreground">Ekuivalen IDR {formatIdr(value.amount_idr)}</p>
            {hasTermCount(value) && <p className="text-xs text-muted-foreground">{value.term_count} termin</p>}
        </div>
    );
}

export type PaymentCardsProps = {
    summary: ResponsePurchasePaymentSummaryDTO | undefined;
    isLoading: boolean;
    isError: boolean;
    onRetry: () => void;
    /** A click on Outstanding passes `undefined` (clear the status); a status card passes its status. */
    onSelectStatus: (status: PurchasePaymentTermStatusDTO | undefined) => void;
};

/** Summary cards of the page. They read the server summary over every filtered row, never the loaded rows (BR23). */
export function PaymentCards({ summary, isLoading, isError, onRetry, onSelectStatus }: PaymentCardsProps) {
    if (isLoading && summary === undefined) {
        return (
            <div role="status" aria-label="Memuat ringkasan pembayaran" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
                {CARDS.map((card) => <Skeleton key={card.key} className="h-28 w-full" />)}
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
    return (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
            {CARDS.map((card) => {
                const body = <CardBody title={card.title} value={summary[card.key]} />;
                const { status } = card;
                return (
                    <Card key={card.key} data-card className="gap-0 py-0">
                        {status === null ? (
                            <div className="p-4">{body}</div>
                        ) : (
                            <Button variant="ghost" className="h-auto w-full items-start justify-start whitespace-normal rounded-md p-4 text-left" onClick={() => onSelectStatus(status)}>
                                {body}
                            </Button>
                        )}
                    </Card>
                );
            })}
        </div>
    );
}
