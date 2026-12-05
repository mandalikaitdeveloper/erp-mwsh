import {
    ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT,
    type ResponseItemStockOutletReturnAttachmentUploadDTO,
} from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import { documentAttachmentOps, type DocumentAttachmentClient } from "../shared/document-attachment.shared.js";

// The outlet return attachments bind the shared helpers (api.md → S7e delta, Attachments; S11). The file lives on the receipt
// through `outlet_return_id`, and `document_id` stays null (data.md → S7e, item_stock_document_attachments).

type OutletReturnMime = ResponseItemStockOutletReturnAttachmentUploadDTO["attachment"]["mime_type"];

const attachments = documentAttachmentOps<OutletReturnMime>({
    link: "outlet_return_id",
    hashNamespace: "item-stock-outlet-return-attachment",
    maxCount: ITEM_STOCK_OUTLET_RETURN_ATTACHMENT_MAX_COUNT,
    label: "item stock outlet return attachment",
});

export type OutletReturnAttachmentClient = DocumentAttachmentClient;

export const outletReturnAttachmentSelect = attachments.select;

export const outletReturnAttachmentRequestHash = attachments.requestHash;

export const outletReturnAttachmentUploadOf = attachments.uploadOf;

export const findOutletReturnAttachmentReplay = (
    client: OutletReturnAttachmentClient,
    outletReturnId: string,
    key: string,
    requestHash: string,
): Promise<ResponseItemStockOutletReturnAttachmentUploadDTO | null> => attachments.findReplay(client, outletReturnId, key, requestHash);

export const assertOutletReturnAttachmentCap = (client: OutletReturnAttachmentClient, outletReturnId: string): Promise<void> =>
    attachments.assertCap(client, outletReturnId);

export const deleteOutletReturnAttachmentObject = attachments.deleteOrphanObject;
