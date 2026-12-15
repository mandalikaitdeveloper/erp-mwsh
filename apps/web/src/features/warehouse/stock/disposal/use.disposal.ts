import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockDisposalDTO, RequestItemStockDisposalApproveDTO, RequestItemStockDisposalCancelDTO, RequestItemStockDisposalDTO, RequestItemStockDisposalUpdateDTO, RequestItemStockRmDisposalDTO, RequestItemStockRmDisposalUpdateDTO, ResponseItemStockDisposalDTO, ResponseItemStockRmDisposalDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import type { ResponseItemStockDisposalAttachmentUploadDTO } from "@erp/shared/warehouse/stock/disposal/disposal-attachment.schema";
import { ITEM_STOCK_POST_REPLAY_CODES, downloadItemStockAttachment, useActionItemStockAttachmentUpload, useItemStockCommit, useItemStockIdentity } from "../use.item-stock-command";
import { DISPOSAL_QUERY_ROOT, disposalQueries } from "./disposal.queries";
import * as service from "./disposal.service";
import type { ItemStockType } from "./disposal.service";

// The item type is the last, optional argument: it defaults to "fg", so the FG screens keep their calls (S4-2c, BR47).
type Create = Omit<RequestItemStockDisposalDTO, "idempotency_key"> | Omit<RequestItemStockRmDisposalDTO, "idempotency_key">;
type Update = RequestItemStockDisposalUpdateDTO | RequestItemStockRmDisposalUpdateDTO;
type Document = ResponseItemStockDisposalDTO | ResponseItemStockRmDisposalDTO;
function useReader(type: ItemStockType) {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    const { itemStockFgRead, itemStockFgDispose, itemStockFgApproveDispose, itemStockRmRead, itemStockRmDispose, itemStockRmApproveDispose } = PERMISSIONS.warehouse;
    const keys = type === "fg" ? { read: itemStockFgRead, dispose: itemStockFgDispose, approve: itemStockFgApproveDispose } : { read: itemStockRmRead, dispose: itemStockRmDispose, approve: itemStockRmApproveDispose };
    const read = !!user && permissions.has(keys.read);
    const dispose = permissions.has(keys.dispose);
    // The list and the document are open to the creator and to the approver (ui.md S7e, Permission matrix).
    return { scope: user?.id ?? "", allowed: read && (dispose || permissions.has(keys.approve)), canDispose: read && dispose };
}
export function useDisposalList(query: QueryItemStockDisposalDTO, type: ItemStockType = "fg") {
    const { scope, allowed } = useReader(type);
    const options = disposalQueries.list(scope, type, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useDisposalDetail(slug: string, type: ItemStockType = "fg") {
    const { scope, allowed } = useReader(type);
    const options = disposalQueries.detail(scope, type, slug);
    return useQuery({ ...options, queryFn: allowed && !!slug ? options.queryFn : skipToken });
}
// The items with REJECT Sisa above 0 at one Gudang, for the item picker. Only the creator reads it; no Gudang, no request.
export function useDisposalItemOptions(locationSlug: string, search: string, type: ItemStockType = "fg") {
    const { scope, canDispose } = useReader(type);
    const options = disposalQueries.itemOptions(scope, type, { location_slug: locationSlug, search: search || undefined, take: 25 });
    return useQuery({ ...options, queryFn: canDispose && !!locationSlug ? options.queryFn : skipToken });
}
function useActionDisposal(type: ItemStockType) {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    return useCommandOutcome<Create, Document, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: ITEM_STOCK_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create(type, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionDisposalFG() {
    return useActionDisposal("fg");
}
export function useActionDisposalRM() {
    return useActionDisposal("rm");
}
export function useActionUploadDisposalAttachment(slug: string, type: ItemStockType = "fg") {
    return useActionItemStockAttachmentUpload<ResponseItemStockDisposalAttachmentUploadDTO>({ slug, root: DISPOSAL_QUERY_ROOT, upload: (target, data, isCurrent) => service.upload(type, target, data, isCurrent) });
}
export function downloadDisposalAttachment(slug: string, attachmentSlug: string, tab: Window, type: ItemStockType = "fg"): Promise<void> {
    return downloadItemStockAttachment(() => service.download(type, slug, attachmentSlug), tab);
}

export function useActionUpdateDisposal(slug: string, type: ItemStockType = "fg") {
    const onSuccess = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    return useMutation<Document, ApiClientError, Update>({ mutationFn: (body) => service.update(type, slug, body), onSuccess });
}
export function useActionCancelDisposal(slug: string, type: ItemStockType = "fg") {
    const onSuccess = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    return useMutation<Document, ApiClientError, RequestItemStockDisposalCancelDTO>({ mutationFn: (body) => service.cancel(type, slug, body), onSuccess });
}
export function useActionApproveDisposal(slug: string, type: ItemStockType = "fg") {
    const onSuccess = useItemStockCommit(DISPOSAL_QUERY_ROOT, true);
    return useMutation<Document, ApiClientError, RequestItemStockDisposalApproveDTO>({ mutationFn: (body) => service.approve(type, slug, body), onSuccess });
}
