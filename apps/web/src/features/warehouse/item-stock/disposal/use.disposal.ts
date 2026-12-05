import { useCallback, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockDisposalDTO, RequestItemStockDisposalDTO, ResponseItemStockDisposalDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import type { ResponseItemStockDisposalAttachmentUploadDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import { DISPOSAL_QUERY_ROOT, disposalQueries } from "./disposal.queries";
import * as service from "./disposal.service";
import { ApiClientError } from "@/lib/api";
function safeDisposalDownloadUrl(url: string, pageProtocol: string): string {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && pageProtocol === "http:")) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
    return parsed.href;
}

const REJECT_POST_REPLAY_CODES = [
    "STOCK_DATE_INVALID",
    "STOCK_LOCATION_NOT_FOUND",
    "STOCK_LOCATION_INVALID",
    "STOCK_ITEM_NOT_FOUND",
    "STOCK_PERIOD_INVALID",
    "STOCK_QTY_INVALID",
    "STOCK_QTY_OUT_OF_RANGE",
    "STOCK_INSUFFICIENT",
    "STOCK_POSTING_CONFLICT",
] as const;
const UPLOAD_POST_REPLAY_CODES = ["DOCUMENT_LIMIT_REACHED", "DOCUMENT_FILE_TOO_LARGE", "DOCUMENT_FILE_INVALID"] as const;

type Create = Omit<RequestItemStockDisposalDTO, "idempotency_key">;
type Upload = { file: File; title: string; fileIdentity: string };
function useIdentity() {
    const store = useStore();
    useAtomValue(currentUserAtom);
    return useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
}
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
function useCommit(stock: boolean) {
    const client = useQueryClient();
    return useCallback(() => {
        void client.invalidateQueries({ queryKey: [DISPOSAL_QUERY_ROOT], type: "all" });
        if (stock) {
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
        }
    }, [client, stock]);
}
export function useActionDisposalFG() {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useIdentity();
    const onCommit = useCommit(true);
    return useCommandOutcome<Create, ResponseItemStockDisposalDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: REJECT_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionUploadDisposalAttachment(slug: string) {
    const slot = useCommandAttemptSlot<Upload, string | null, string>();
    const readIdentity = useIdentity();
    const onCommit = useCommit(false);
    const outcome = useCommandOutcome<Upload, ResponseItemStockDisposalAttachmentUploadDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: UPLOAD_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.upload(target, { file: body.file, title: body.title, idempotency_key: key }, isCurrent),
        onCommit,
    });
    const identities = useRef(new WeakMap<File, string>());
    const submit = useCallback((payload: { file: File; title: string }) => {
        let fileIdentity = identities.current.get(payload.file);
        if (!fileIdentity) {
            fileIdentity = crypto.randomUUID();
            identities.current.set(payload.file, fileIdentity);
        }
        return outcome.submit({ ...payload, fileIdentity });
    }, [outcome.submit]);
    return { ...outcome, submit };
}
export async function downloadDisposalAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    tab.opener = null;
    try {
        const result = await service.download(slug, attachmentSlug);
        tab.location.href = safeDisposalDownloadUrl(result.url, window.location.protocol);
    } catch (error) {
        tab.close();
        throw error;
    }
}

export function useActionDisposalChanges(slug: string) {
    const onCommit = useCommit(true);
    const update = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalUpdateDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalUpdateDTO) => service.update(slug, body), onSuccess: onCommit });
    const cancel = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalCancelDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalCancelDTO) => service.cancel(slug, body), onSuccess: onCommit });
    const approve = useMutation<ResponseItemStockDisposalDTO, ApiClientError, import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalApproveDTO>({ mutationFn: (body: import("@erp/shared/warehouse/item-stock/disposal/disposal.schema").RequestItemStockDisposalApproveDTO) => service.approve(slug, body), onSuccess: onCommit });
    return { update, cancel, approve };
}
