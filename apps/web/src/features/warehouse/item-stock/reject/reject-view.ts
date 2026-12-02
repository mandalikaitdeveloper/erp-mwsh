import { ApiClientError } from "@/lib/api";
export function safeRejectDownloadUrl(url: string, pageProtocol: string): string {
 const parsed = new URL(url);
 if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && pageProtocol === "http:")) throw new ApiClientError(502, "Tautan unduhan lampiran tidak aman.");
 return parsed.href;
}
