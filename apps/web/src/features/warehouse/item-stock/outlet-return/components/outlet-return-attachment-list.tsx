import { useSetAtom } from "jotai";
import type { ResponseItemStockOutletReturnAttachmentDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import { errorAtom } from "@/shared/store";
import { downloadOutletReturnAttachment } from "../use.outlet-return";

/** The attachments of a receipt. The tab opens in the click, so a popup blocker does not stop the presigned download (file-upload skill, FS03). */
export function OutletReturnAttachmentList({ slug, attachments }: { slug: string; attachments: ResponseItemStockOutletReturnAttachmentDTO[] }) {
    const setError = useSetAtom(errorAtom);
    const download = (attachmentSlug: string) => {
        const tab = window.open("", "_blank");
        if (!tab) {
            setError({ message: "Jendela unduhan diblokir. Izinkan pop-up, lalu coba lagi." });
            return;
        }
        void downloadOutletReturnAttachment(slug, attachmentSlug, tab).catch(() => setError({ message: "Lampiran gagal diunduh. Coba lagi." }));
    };
    return (
        <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">Lampiran</h2>
            {attachments.length === 0 ? <p>Tidak ada lampiran.</p> : attachments.map((attachment) => (
                <div key={attachment.slug} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{attachment.title} — {attachment.original_name} ({formatNumber(attachment.size_bytes)} byte)</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => download(attachment.slug)}>Unduh</Button>
                </div>
            ))}
        </section>
    );
}
