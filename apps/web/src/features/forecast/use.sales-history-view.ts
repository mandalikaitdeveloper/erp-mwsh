import { useCallback, useState } from "react";
import { readSalesHistoryView, writeSalesHistoryView, type SalesHistoryView } from "./sales-history-view";

/** Sales History display filter of this browser (Forecast FG and Others share one value). */
export function useSalesHistoryView(): [SalesHistoryView, (view: SalesHistoryView) => void] {
    const [view, setView] = useState<SalesHistoryView>(() => readSalesHistoryView());
    const change = useCallback((next: SalesHistoryView) => {
        setView(next);
        writeSalesHistoryView(next);
    }, []);
    return [view, change];
}
