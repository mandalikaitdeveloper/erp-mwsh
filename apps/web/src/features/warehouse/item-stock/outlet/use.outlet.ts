import { useCallback } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import type {
    QueryItemStockOutletCardDTO,
    QueryItemStockOutletDTO,
    QueryItemStockOutletOptionDTO,
    QueryItemStockOutletReportDTO,
    RequestItemStockOutletAdjustDTO,
    RequestItemStockOutletConditionDTO,
    RequestItemStockOutletConditionReverseDTO,
    ResponseItemStockOutletAdjustDTO,
    ResponseItemStockOutletConditionDTO,
    ResponseItemStockOutletReportDTO,
} from "@erp/shared/warehouse/item-stock/outlet/outlet.schema";
import { isItemStockCardItemId } from "../card/card-state";
import { ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, ITEM_STOCK_POST_REPLAY_CODES, useItemStockCommit, useItemStockIdentity } from "../shared/use.item-stock-command";
import { ITEM_STOCK_ADJUST_POST_REPLAY_CODES } from "../stock/use.stock";
import { withReportRateLimitText } from "../stock/stock-report";
import { OUTLET_ITEM_STOCK_QUERY_ROOT, outletItemStockQueries } from "./outlet.queries";
import * as service from "./outlet.service";
import type { OutletItemStockSearch } from "./outlet-state";

// The codes that a resend can answer for sure: the S7e adjust codes (the outlet is not live, the result is below 0),
// and for the condition move the date and the condition codes (api.md S7f delta, Error cases).
const CONDITION_POST_REPLAY_CODES = [...ITEM_STOCK_POST_REPLAY_CODES, "STOCK_CONDITION_INVALID"] as const;
type Adjust = Omit<RequestItemStockOutletAdjustDTO, "idempotency_key">;
type Condition = Omit<RequestItemStockOutletConditionDTO, "idempotency_key">;
type Reverse = Omit<RequestItemStockOutletConditionReverseDTO, "idempotency_key">;

// READ gate: the outlet item stock read key (BR85). The API is the authority; this only keeps the query idle (UX).
export function useOutletItemStockReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(PERMISSIONS.outlet.itemStockRead) };
}

export function useOutletItemStockList(query: QueryItemStockOutletDTO) {
    const { scope, allowed } = useOutletItemStockReader();
    const options = outletItemStockQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

export function useOutletItemStockOptions(query: QueryItemStockOutletOptionDTO) {
    const { scope, allowed } = useOutletItemStockReader();
    const options = outletItemStockQueries.options(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}

// The search box of Daftar is debounced into the URL; a search change resets the page to 1 (FD04).
export function useOutletItemStockTableState(search: OutletItemStockSearch, onSearchChange: (patch: Partial<OutletItemStockSearch>) => void) {
    const commit = useCallback((value: string) => onSearchChange({ search: value.trim() || undefined, page: 1 }), [onSearchChange]);
    const input = useDebouncedUrlInput(search.search ?? "", commit);
    return { search: input.value, setSearch: input.setValue };
}

// Idle for an item id that is not a GUID and for a URL without an outlet: the API would answer 422 on every read.
export function useOutletItemStockCard(itemId: string, query: QueryItemStockOutletCardDTO) {
    const { scope, allowed } = useOutletItemStockReader();
    const options = outletItemStockQueries.card(scope, itemId, query);
    return useQuery({ ...options, queryFn: allowed && query.outlet !== "" && isItemStockCardItemId(itemId) ? options.queryFn : skipToken });
}

export function useOutletConditionDetail(slug: string) {
    const { scope, allowed } = useOutletItemStockReader();
    const options = outletItemStockQueries.condition(scope, slug);
    return useQuery({ ...options, queryFn: allowed && !!slug ? options.queryFn : skipToken });
}

// WRITE — adjust. One key per payload; a new panel open (a new hook instance) gets a new key (FS10, FS12).
export function useFormOutletAdjust() {
    const slot = useCommandAttemptSlot<Adjust, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(OUTLET_ITEM_STOCK_QUERY_ROOT, false);
    return useCommandOutcome<Adjust, ResponseItemStockOutletAdjustDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: ITEM_STOCK_ADJUST_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.adjust({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}

// ACTION — the condition move Good to Return, and its reversal.
export function useActionOutletCondition() {
    const slot = useCommandAttemptSlot<Condition, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(OUTLET_ITEM_STOCK_QUERY_ROOT, false);
    return useCommandOutcome<Condition, ResponseItemStockOutletConditionDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: CONDITION_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.createCondition({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}

export function useActionReverseOutletCondition(slug: string) {
    const slot = useCommandAttemptSlot<Reverse, string | null, string>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(OUTLET_ITEM_STOCK_QUERY_ROOT, false);
    return useCommandOutcome<Reverse, ResponseItemStockOutletConditionDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.reverseCondition(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}

// ACTION — report of the Daftar (CSV and print, BR36). A 429 gets the report text, never the server text.
export function useActionOutletReport() {
    return useActionTableReport<Omit<QueryItemStockOutletReportDTO, "format">, ResponseItemStockOutletReportDTO>({
        csv: (filters) => withReportRateLimitText(() => service.reportCsv(filters)),
        report: (filters) => withReportRateLimitText(() => service.report(filters)),
        print: printTableReportInHost,
        filename: "stok-item-outlet.csv",
    });
}
