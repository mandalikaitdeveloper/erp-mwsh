import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockDisposalDTO, RequestItemStockDisposalDTO, ResponseItemStockDisposalDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import type { ResponseItemStockDisposalAttachmentUploadDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
import { ITEM_STOCK_POST_REPLAY_CODES, downloadItemStockAttachment, useActionItemStockAttachmentUpload, useItemStockCommit, useItemStockIdentity } from "../shared/use.item-stock-command";
import { DISPOSAL_QUERY_ROOT, disposalQueries } from "./disposal.queries";
import * as service from "./disposal.service";
import { ApiClientError } from "@/lib/api";

type Create = Omit<RequestItemStockDisposalDTO, "idempotency_key">;
function useReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const read = !!user && permissions.has(PERMISSIONS.warehouse.itemStockFgRead);
    const dispose = permissions.has(PERMISSIONS.warehouse.itemStockFgDispose);
    // The list and the document are open to the creator and to the approver (ui.md S7e, Permission matrix).
    return { scope: user?.id ?? "", allowed: read && (dispose || permissions.has(PERMISSIONS.warehouse.itemStockFgApproveDispose)), canDispose: read && dispose };
}
export function useDisposalList(query: QueryItemStockDisposalDTO) {
    const { scope, allowed } = useReader();
    const options = disposalQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useDisposalDetail(slug: string) {
    const { scope, allowed } = useReader();
    const options = disposalQueries.detail(scope, slug);
    return useQuery({ ...options, queryFn: allowed && !!slug ? options.queryFn : skipToken });
}
// The FG items with REJECT Sisa above 0 at one Gudang, for the item picker. Only the creator reads it; no Gudang, no request.
export function useDisposalItemOptions(locationSlug: string, search: string) {
    const { scope, canDispose } = useReader();
    const options = disposalQueries.itemOptions(scope, { location_slug: locationSlug, search: search || undefined, take: 25 });
    return useQuery({ ...options, queryFn: canDispose && !!locationSlug ? options.queryFn : skipToken });
}
export function useActionDisposalFG() {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    return useCommandOutcome<Create, ResponseItemStockDisposalDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: ITEM_STOCK_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionUploadDisposalAttachment(slug: string) {
    return useActionItemStockAttachmentUpload<ResponseItemStockDisposalAttachmentUploadDTO>({ slug, root: DISPOSAL_QUERY_ROOT, upload: service.upload });
}
export function downloadDisposalAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    return downloadItemStockAttachment(() => service.download(slug, attachmentSlug), tab);
}

export function useActionDisposalChanges(slug: string) {
    const onCommit = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    const update = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalUpdateDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalUpdateDTO) => service.update(slug, body), onSuccess: onCommit });
    const cancel = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalCancelDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalCancelDTO) => service.cancel(slug, body), onSuccess: onCommit });
    const approve = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalApproveDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalApproveDTO) => service.approve(slug, body), onSuccess: onCommit });
    return { update, cancel, approve };
}
