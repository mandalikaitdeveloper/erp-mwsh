import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import { safeItemStockDownloadUrl } from "./download-url";

/** The codes of a stock write that a resend can answer for sure after the first send was lost. Each command adds its own. */
export const ITEM_STOCK_POST_REPLAY_CODES = [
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
/** The codes of a reverse, cancel, or approve on an existing document. */
export const ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES = [...ITEM_STOCK_POST_REPLAY_CODES, "STALE_VERSION", "STOCK_DOCUMENT_REVERSED", "STOCK_DOCUMENT_STATE_INVALID"] as const;
export const ITEM_STOCK_UPLOAD_POST_REPLAY_CODES = ["DOCUMENT_LIMIT_REACHED", "DOCUMENT_FILE_TOO_LARGE", "DOCUMENT_FILE_INVALID"] as const;

type Upload = { file: File; title: string; fileIdentity: string };

export function useItemStockIdentity() {
    const store = useStore();
    useAtomValue(currentUserAtom);
    return useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
}

/** After a confirmed write: refresh the document reads of `root`, and the stock reads when the write moved stock. */
export function useItemStockCommit(root: string, stock: boolean) {
    const client = useQueryClient();
    return useCallback(() => {
        void client.invalidateQueries({ queryKey: [root], type: "all" });
        if (stock) {
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
        }
    }, [client, root, stock]);
}

interface AttachmentUploadOptions<TResponse> {
    slug: string;
    root: string;
    upload: (slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent: () => boolean) => Promise<TResponse>;
}

/** One key per file: the same File object keeps its key for a resend, a new File gets a new key (FS10). */
export function useActionItemStockAttachmentUpload<TResponse>({ slug, root, upload }: AttachmentUploadOptions<TResponse>) {
    const slot = useCommandAttemptSlot<Upload, string | null, string>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(root, false);
    const outcome = useCommandOutcome<Upload, TResponse, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: ITEM_STOCK_UPLOAD_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => upload(target, { file: body.file, title: body.title, idempotency_key: key }, isCurrent),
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

/** FS03: the tab opens in the click. The presigned URL is set on it only after the protocol check; a failure closes it. */
export async function downloadItemStockAttachment(fetchUrl: () => Promise<{ url: string }>, tab: Window): Promise<void> {
    tab.opener = null;
    try {
        const result = await fetchUrl();
        tab.location.href = safeItemStockDownloadUrl(result.url, window.location.protocol);
    } catch (error) {
        tab.close();
        throw error;
    }
}
