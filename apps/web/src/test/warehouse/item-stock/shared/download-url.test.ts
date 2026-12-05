import { describe, expect, it } from "vitest";
import { ApiClientError } from "@/lib/api";
import { safeItemStockDownloadUrl } from "@/features/warehouse/item-stock/shared/download-url";

describe("safeItemStockDownloadUrl", () => {
    it("accepts https on any page and http only on an http page", () => {
        expect(safeItemStockDownloadUrl("https://example.com/a", "https:")).toBe("https://example.com/a");
        expect(safeItemStockDownloadUrl("https://example.com/a", "http:")).toBe("https://example.com/a");
        expect(safeItemStockDownloadUrl("http://localhost/a", "http:")).toBe("http://localhost/a");
    });
    it.each([
        ["http://example.com/a", "https:"],
        ["javascript:alert(1)", "https:"],
        ["javascript:alert(1)", "http:"],
        ["data:text/html,hello", "https:"],
    ])("rejects %s on a %s page with a 502 ApiClientError", (url, protocol) => {
        let thrown: unknown;
        try { safeItemStockDownloadUrl(url, protocol); } catch (error) { thrown = error; }
        expect(thrown).toBeInstanceOf(ApiClientError);
        expect(thrown).toMatchObject({ status: 502, message: "Tautan unduhan lampiran tidak aman." });
    });
});
