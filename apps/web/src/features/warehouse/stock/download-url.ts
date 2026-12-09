import { ApiClientError } from "@/lib/api";

/** FS03: a presigned attachment URL opens only over https, or over http when the page itself runs on http (local dev). */
export function safeItemStockDownloadUrl(url: string, pageProtocol: string): string {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && pageProtocol === "http:")) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
    return parsed.href;
}
