import { useEffect } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ForecastHistoryContextDTO } from "@erp/shared/forecast/history/history-meta.schema";
import type { QueryForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import { ArchiveView } from "./archive-view";
import { archivedUrlPeriod } from "./history-url";

export function ArchivedPeriodView({ context, filters }: { context: ForecastHistoryContextDTO; filters: QueryForecastHistoryDTO }) {
    const navigate = useNavigate();
    const search = useSearch({ strict: false });
    const saved = archivedUrlPeriod(context);
    const savedHorizon = saved?.horizon;
    const savedPoMonths = saved?.po_months;
    useEffect(() => {
        if (savedHorizon === undefined || (search.horizon === savedHorizon && (savedPoMonths === undefined || search.po_months === savedPoMonths))) return;
        if (context.scope === "RM") void navigate({ to: "/forecast/rm", search: (previous) => ({ ...previous, horizon: savedHorizon, ...(savedPoMonths === undefined ? {} : { po_months: savedPoMonths }) }), replace: true });
        else if (context.scope === "FG_OTHERS") void navigate({ to: "/forecast/others", search: (previous) => ({ ...previous, horizon: savedHorizon }), replace: true });
        else void navigate({ to: "/forecast", search: (previous) => ({ ...previous, horizon: savedHorizon }), replace: true });
    }, [savedHorizon, savedPoMonths, search.horizon, search.po_months, context.scope, navigate]);
    if (context.state === "LIVE") return null;
    return <ArchiveView key={context.archive_id} context={context} filters={filters} onFilters={(patch) => void navigate({ to: "/forecast/history", search: { archive_id: context.archive_id, ...filters, ...patch }, replace: true })} />;
}
