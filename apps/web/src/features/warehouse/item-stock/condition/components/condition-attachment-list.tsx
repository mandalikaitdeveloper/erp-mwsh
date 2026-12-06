import type { ResponseItemStockConditionAttachmentDTO } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
import { Button } from "@/components/ui/button";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { downloadConditionAttachment } from "../use.condition";

export function ConditionAttachmentList({ slug, attachments }: { slug: string; attachments: ResponseItemStockConditionAttachmentDTO[] }) {
    const setError = useSetAtom(errorAtom);
    return <section className="flex flex-col gap-2"><h2 className="text-lg font-semibold">Lampiran</h2>
        {attachments.length === 0 ? <p>Tidak ada lampiran.</p> : attachments.map((attachment) => (
            <div key={attachment.slug} className="flex items-center justify-between gap-3">
                <span>{attachment.title} — {attachment.original_name} ({attachment.size_bytes} byte)</span>
                <Button variant="outline" onClick={() => {
                    const tab = window.open("", "_blank");
                    if (!tab) {
                        setError({ message: "Jendela unduhan diblokir. Izinkan pop-up, lalu coba lagi." });
                        return;
                    }
                    void downloadConditionAttachment(slug, attachment.slug, tab).catch(() => setError({ message: "Lampiran gagal diunduh. Coba lagi." }));
                }}>Unduh</Button>
            </div>
        ))}
    </section>;
}
