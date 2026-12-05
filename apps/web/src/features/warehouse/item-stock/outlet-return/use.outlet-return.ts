import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockOutletReturnDTO, RequestItemStockOutletReturnDTO, RequestItemStockOutletReturnReverseDTO, ResponseItemStockOutletReturnDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import type { ResponseItemStockOutletReturnAttachmentUploadDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import { ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, ITEM_STOCK_POST_REPLAY_CODES, downloadItemStockAttachment, useActionItemStockAttachmentUpload, useItemStockCommit, useItemStockIdentity } from "../shared/use.item-stock-command";
import { OUTLET_RETURN_QUERY_ROOT, outletReturnQueries } from "./outlet-return.queries";
import * as service from "./outlet-return.service";

// api.md S7e Error cases: an outlet the Gudang does not supply, and an RM item, are refused for sure.
const CREATE_POST_REPLAY_CODES = [...ITEM_STOCK_POST_REPLAY_CODES, "STOCK_OUTLET_NOT_SUPPLIED", "STOCK_CONDITION_INVALID"] as const;
type Create = Omit<RequestItemStockOutletReturnDTO, "idempotency_key">;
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
// The outlets that the chosen Gudang supplies. No Gudang, no request (UX: the select is disabled until then).
export function useOutletReturnOutletOptions(locationSlug: string) {
    const { scope, allowed } = useReader();
    const options = outletReturnQueries.outletOptions(scope, locationSlug);
    return useQuery({ ...options, queryFn: allowed && !!locationSlug ? options.queryFn : skipToken });
}
export function useActionOutletReturnFG() {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(OUTLET_RETURN_QUERY_ROOT, true);
    return useCommandOutcome<Create, ResponseItemStockOutletReturnDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: CREATE_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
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
export function useActionUploadOutletReturnAttachment(slug: string) {
    return useActionItemStockAttachmentUpload<ResponseItemStockOutletReturnAttachmentUploadDTO>({ slug, root: OUTLET_RETURN_QUERY_ROOT, upload: service.upload });
}
export function downloadOutletReturnAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    return downloadItemStockAttachment(() => service.download(slug, attachmentSlug), tab);
}
