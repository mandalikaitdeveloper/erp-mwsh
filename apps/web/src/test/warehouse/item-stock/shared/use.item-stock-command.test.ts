/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { downloadItemStockAttachment } from "@/features/warehouse/item-stock/shared/use.item-stock-command";

const tab = () => ({ opener: window, location: { href: "" }, close: vi.fn() });
// reason: a stand-in for the popup window; the helper reads only opener, location.href, and close.
const asWindow = (value: ReturnType<typeof tab>) => value as unknown as Window;

it("opens the presigned URL in the tab without an opener (FS03)", async () => {
    const popup = tab();
    await downloadItemStockAttachment(() => Promise.resolve({ url: "https://example.com/file" }), asWindow(popup));
    expect(popup.opener).toBeNull();
    expect(popup.location.href).toBe("https://example.com/file");
    expect(popup.close).not.toHaveBeenCalled();
});

it("closes the tab and rethrows when the URL is not safe", async () => {
    const popup = tab();
    await expect(downloadItemStockAttachment(() => Promise.resolve({ url: "javascript:alert(1)" }), asWindow(popup))).rejects.toBeInstanceOf(ApiClientError);
    expect(popup.location.href).toBe("");
    expect(popup.close).toHaveBeenCalledOnce();
});

it("closes the tab and rethrows when the request fails", async () => {
    const popup = tab();
    const failure = new ApiClientError(404, "Tidak ditemukan");
    await expect(downloadItemStockAttachment(() => Promise.reject(failure), asWindow(popup))).rejects.toBe(failure);
    expect(popup.close).toHaveBeenCalledOnce();
});
