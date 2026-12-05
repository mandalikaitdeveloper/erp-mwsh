import { useCallback, useRef } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockConditionDTO, RequestItemStockConditionDTO, RequestItemStockConditionReverseDTO, ResponseItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import type { ResponseItemStockConditionAttachmentUploadDTO } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { ITEM_STOCK_QUERY_ROOT } from "../stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "../tab/tab.queries";
import { CONDITION_QUERY_ROOT, conditionQueries } from "./condition.queries";
import * as service from "./condition.service";
import { ApiClientError } from "@/lib/api";
function safeConditionDownloadUrl(url: string, pageProtocol: string): string {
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
const REVERSE_POST_REPLAY_CODES = [...REJECT_POST_REPLAY_CODES, "STALE_VERSION", "STOCK_DOCUMENT_REVERSED", "STOCK_DOCUMENT_STATE_INVALID"] as const;
const UPLOAD_POST_REPLAY_CODES = ["DOCUMENT_LIMIT_REACHED", "DOCUMENT_FILE_TOO_LARGE", "DOCUMENT_FILE_INVALID"] as const;

type Create = Omit<RequestItemStockConditionDTO, "idempotency_key">;
type Reverse = Omit<RequestItemStockConditionReverseDTO, "idempotency_key">;
type Upload = { file: File; title: string; fileIdentity: string };
function useIdentity() {
    const store = useStore();
    useAtomValue(currentUserAtom);
    return useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
}
function useReader() {
    const user = useAtomValue(currentUserAtom);
    const permissions = usePermissions();
    return { scope: user?.id ?? "", allowed: !!user && permissions.has(PERMISSIONS.warehouse.itemStockFgRead) && (permissions.has(PERMISSIONS.warehouse.itemStockFgReject) || permissions.has(PERMISSIONS.warehouse.itemStockFgReturn)) };
}
export function useConditionList(query: QueryItemStockConditionDTO) {
    const { scope, allowed } = useReader();
    const options = conditionQueries.list(scope, query);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useConditionDetail(slug: string) {
    const { scope, allowed } = useReader();
    const options = conditionQueries.detail(scope, slug);
    return useQuery({ ...options, queryFn: allowed && !!slug ? options.queryFn : skipToken });
}
function useCommit(stock: boolean) {
    const client = useQueryClient();
    return useCallback(() => {
        void client.invalidateQueries({ queryKey: [CONDITION_QUERY_ROOT], type: "all" });
        if (stock) {
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" });
            void client.invalidateQueries({ queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" });
        }
    }, [client, stock]);
}
export function useActionConditionFG() {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useIdentity();
    const onCommit = useCommit(true);
    return useCommandOutcome<Create, ResponseItemStockConditionDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: REJECT_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionReverseCondition(slug: string) {
    const slot = useCommandAttemptSlot<Reverse, string | null, string>();
    const readIdentity = useIdentity();
    const onCommit = useCommit(true);
    return useCommandOutcome<Reverse, ResponseItemStockConditionDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: REVERSE_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.reverse(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionUploadConditionAttachment(slug: string) {
    const slot = useCommandAttemptSlot<Upload, string | null, string>();
    const readIdentity = useIdentity();
    const onCommit = useCommit(false);
    const outcome = useCommandOutcome<Upload, ResponseItemStockConditionAttachmentUploadDTO, string | null, string>({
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
export async function downloadConditionAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    tab.opener = null;
    try {
        const result = await service.download(slug, attachmentSlug);
        tab.location.href = safeConditionDownloadUrl(result.url, window.location.protocol);
    } catch (error) {
        tab.close();
        throw error;
    }
}
