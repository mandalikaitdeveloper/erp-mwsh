import { useSetAtom } from "jotai";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";
import { errorAtom } from "@/shared/store";

interface Attachment { slug: string; title: string; original_name: string; size_bytes: number }
interface Props {
    slug: string;
    attachments: Attachment[];
    /** The feature download: it sets the presigned URL on the tab after the protocol check (FS03). */
    download: (slug: string, attachmentSlug: string, tab: Window) => Promise<void>;
}

/** The attachments of an item document. The tab opens in the click, so a popup blocker does not stop the presigned download (file-upload skill, FS03). */
export function ItemStockAttachmentList({ slug, attachments, download }: Props) {
    const setError = useSetAtom(errorAtom);
    const open = (attachmentSlug: string) => {
        const tab = window.open("", "_blank");
        if (!tab) {
            setError({ message: "Jendela unduhan diblokir. Izinkan pop-up, lalu coba lagi." });
            return;
        }
        void download(slug, attachmentSlug, tab).catch(() => setError({ message: "Lampiran gagal diunduh. Coba lagi." }));
    };
    return (
        <>
            {attachments.length === 0 ? <p>Tidak ada lampiran.</p> : attachments.map((attachment) => (
                <div key={attachment.slug} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">{attachment.title} — {attachment.original_name} ({formatNumber(attachment.size_bytes)} byte)</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => open(attachment.slug)}>Unduh</Button>
                </div>
            ))}
        </>
    );
}
