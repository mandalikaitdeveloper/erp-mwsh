import type { PurchaseOrderStatusDTO } from "@erp/shared";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

type Items = NonNullable<ResponsePurchaseOrderDTO["items"]>;
type Item = Items[number];
type Receipt = NonNullable<ResponsePurchaseOrderDTO["receipts"]>[number];

// IM25: a line of a general item skips QC Incoming and stock. The server decides again from
// the item kind under the item lock (AB16); these helpers only choose what the screen offers.
export const isGeneralLine = (item: Item): boolean => item.rm.item_kind === "GENERAL";

export const openGeneralLines = (items: Items): Item[] =>
    items.filter((item) => isGeneralLine(item) && item.open_qty > 0);

export const roleLines = (items: Items): Item[] => items.filter((item) => !isGeneralLine(item));

export const canReceiveGeneral = (status: PurchaseOrderStatusDTO, items: Items): boolean =>
    (status === "ORDERED" || status === "PARTIALLY_RECEIVED") && openGeneralLines(items).length > 0;

export const isGeneralReceipt = (receipt: Receipt, items: Items): boolean =>
    receipt.items.length > 0 &&
    receipt.items.every((receiptItem) => {
        const line = items.find((item) => item.slug === receiptItem.po_item_slug);
        return line !== undefined && isGeneralLine(line);
    });

export const canReverseGeneralReceipt = (receipt: Receipt, items: Items): boolean =>
    receipt.type === "RECEIPT" &&
    isGeneralReceipt(receipt, items) &&
    receipt.items.every((receiptItem) => receiptItem.is_reversible);
