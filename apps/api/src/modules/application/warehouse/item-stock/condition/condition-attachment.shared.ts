import {
    ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT,
    type ResponseItemStockConditionAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { documentAttachmentOps, type DocumentAttachmentClient } from "../shared/document-attachment.shared.js";

// The FG condition attachments bind the shared helpers (api.md → Behavior rules, Attachments; S11). The file lives on the document
// through `document_id`. The shared helpers do the rest (shared/document-attachment.shared.ts).

type RejectMime = ResponseItemStockConditionAttachmentUploadDTO["attachment"]["mime_type"];

const attachments = documentAttachmentOps<RejectMime>({
    link: "document_id",
    hashNamespace: "item-stock-reject-attachment",
    maxCount: ITEM_STOCK_CONDITION_ATTACHMENT_MAX_COUNT,
    label: "item stock condition attachment",
});

export type RejectAttachmentClient = DocumentAttachmentClient;

export const rejectAttachmentSelect = attachments.select;

export const rejectAttachmentRequestHash = attachments.requestHash;

export const rejectAttachmentUploadOf = attachments.uploadOf;

export const findRejectAttachmentReplay = (
    client: RejectAttachmentClient,
    documentId: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockConditionAttachmentUploadDTO | null> => attachments.findReplay(client, documentId, key, requestHash);

export const assertRejectAttachmentCap = (client: RejectAttachmentClient, documentId: string): Promise<void> =>
    attachments.assertCap(client, documentId);

export const deleteRejectAttachmentObject = attachments.deleteOrphanObject;
