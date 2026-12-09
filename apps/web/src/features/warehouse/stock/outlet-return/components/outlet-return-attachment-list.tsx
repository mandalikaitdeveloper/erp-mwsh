import type { ResponseItemStockOutletReturnAttachmentDTO } from "@erp/shared/warehouse/stock/outlet-return/outlet-return-attachment.schema";
import { ItemStockAttachmentList } from "@/features/warehouse/stock/components/item-stock-attachment-list";
import { downloadOutletReturnAttachment } from "../use.outlet-return";

/** The attachments of a receipt. */
export function OutletReturnAttachmentList({ slug, attachments }: { slug: string; attachments: ResponseItemStockOutletReturnAttachmentDTO[] }) {
    return (
        <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">Lampiran</h2>
            <ItemStockAttachmentList slug={slug} attachments={attachments} download={downloadOutletReturnAttachment} />
        </section>
    );
}
