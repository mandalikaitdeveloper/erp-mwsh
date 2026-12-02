import { expect, it } from "vitest";
import { safeRejectDownloadUrl } from "@/features/warehouse/item-stock/reject/reject-view";
it("rejects insecure downloads on HTTPS", () => {
 expect(safeRejectDownloadUrl("https://example.com/a", "https:")).toBe("https://example.com/a");
 expect(() => safeRejectDownloadUrl("http://example.com/a", "https:")).toThrow();
 expect(safeRejectDownloadUrl("http://localhost/a", "http:")).toBe("http://localhost/a");
});
