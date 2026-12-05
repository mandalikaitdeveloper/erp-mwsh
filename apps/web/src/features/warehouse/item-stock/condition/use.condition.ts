import { skipToken, useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { QueryItemStockConditionDTO, RequestItemStockConditionDTO, RequestItemStockConditionReverseDTO, ResponseItemStockConditionDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import type { ResponseItemStockConditionAttachmentUploadDTO } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES, ITEM_STOCK_POST_REPLAY_CODES, downloadItemStockAttachment, useActionItemStockAttachmentUpload, useItemStockCommit, useItemStockIdentity } from "../shared/use.item-stock-command";
import { CONDITION_QUERY_ROOT, conditionQueries } from "./condition.queries";
import * as service from "./condition.service";

// api.md S7e Error cases: an RM item in a condition move answers 400 STOCK_CONDITION_INVALID.
const CREATE_POST_REPLAY_CODES = [...ITEM_STOCK_POST_REPLAY_CODES, "STOCK_CONDITION_INVALID"] as const;
type Create = Omit<RequestItemStockConditionDTO, "idempotency_key">;
type Reverse = Omit<RequestItemStockConditionReverseDTO, "idempotency_key">;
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
export function useActionConditionFG() {
    const slot = useCommandAttemptSlot<Create, string | null, null>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(CONDITION_QUERY_ROOT, true);
    return useCommandOutcome<Create, ResponseItemStockConditionDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        postReplayCodes: CREATE_POST_REPLAY_CODES,
        execute: (body, key, isCurrent) => service.create({ ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionReverseCondition(slug: string) {
    const slot = useCommandAttemptSlot<Reverse, string | null, string>();
    const readIdentity = useItemStockIdentity();
    const onCommit = useItemStockCommit(CONDITION_QUERY_ROOT, true);
    return useCommandOutcome<Reverse, ResponseItemStockConditionDTO, string | null, string>({
        slot,
        readIdentity,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug,
        postReplayCodes: ITEM_STOCK_DOCUMENT_POST_REPLAY_CODES,
        execute: (body, key, isCurrent, target) => service.reverse(target, { ...body, idempotency_key: key }, isCurrent),
        onCommit,
    });
}
export function useActionUploadConditionAttachment(slug: string) {
    return useActionItemStockAttachmentUpload<ResponseItemStockConditionAttachmentUploadDTO>({ slug, root: CONDITION_QUERY_ROOT, upload: service.upload });
}
export function downloadConditionAttachment(slug: string, attachmentSlug: string, tab: Window): Promise<void> {
    return downloadItemStockAttachment(() => service.download(slug, attachmentSlug), tab);
}
