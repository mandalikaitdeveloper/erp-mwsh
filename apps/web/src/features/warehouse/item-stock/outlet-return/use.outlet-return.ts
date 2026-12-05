import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockOutletReturnDTO, RequestItemStockOutletReturnReverseDTO, ResponseItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, downloadItemStockAttachment, useItemStockCommit, useItemStockIdentity } from "../shared/use.item-stock-command";
import { OUTLET_RETURN_QUERY_ROOT, outletReturnQueries } from "./outlet-return.queries";
import * as service from "./outlet-return.service";

type Reverse = Omit<RequestItemStockOutletReturnReverseDTO, "idempotency_key">;
function useReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(PERMISSIONS.warehouse.itemStockFgRead) && permissions.has(PERMISSIONS.warehouse.itemStockFgOutletReturn) };
}
export function useOutletReturnList(query: QueryItemStockOutletReturnDTO) {
    const { scope, allowed } = useReader();
    const options = outletReturnQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useOutletReturnDetail(slug: string) {
    const { scope, allowed } = useReader();
    const options = outletReturnQueries.detail(scope, slug);
    return useQuery({ ...options, queryFn: allowed && !!slug ? options.queryFn : skipToken });
}
export function useActionReverseOutletReturn(slug: string) {
    const slot = useCommandAttemptSlot<Reverse, string | null, string>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(OUTLET_RETURN_QUERY_ROOT, true);
    return useCommandOutcome<Reverse, ResponseItemStockOutletReturnDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.reverse(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function downloadOutletReturnAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    return downloadItemStockAttachment(() => service.download(slug, attachmentSlug), tab);
}
