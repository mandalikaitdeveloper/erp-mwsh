import {
    ITEM_STOCK_DISPOSAL_ATTACHMENT_MAX_COUNT,
    type ResponseItemStockDisposalAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
import { documentAttachmentOps, type DocumentAttachmentClient } from "../shared/document-attachment.shared.js";

// The disposal attachments bind the shared helpers (api.md → S7e delta, Attachments; S11). The file lives on the disposal through
// `disposal_id`, and `document_id` stays null (data.md → S7e, item_stock_document_attachments).

type DisposalMime = ResponseItemStockDisposalAttachmentUploadDTO["attachment"]["mime_type"];

const attachments = documentAttachmentOps<DisposalMime>({
    link: "disposal_id",
    hashNamespace: "item-stock-disposal-attachment",
    maxCount: ITEM_STOCK_DISPOSAL_ATTACHMENT_MAX_COUNT,
    label: "item stock disposal attachment",
});

export type DisposalAttachmentClient = DocumentAttachmentClient;

export const disposalAttachmentSelect = attachments.select;

export const disposalAttachmentRequestHash = attachments.requestHash;

export const disposalAttachmentUploadOf = attachments.uploadOf;

export const findDisposalAttachmentReplay = (
    client: DisposalAttachmentClient,
    disposalId: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockDisposalAttachmentUploadDTO | null> => attachments.findReplay(client, disposalId, key, requestHash);

export const assertDisposalAttachmentCap = (client: DisposalAttachmentClient, disposalId: string): Promise<void> =>
    attachments.assertCap(client, disposalId);

export const deleteDisposalAttachmentObject = attachments.deleteOrphanObject;
