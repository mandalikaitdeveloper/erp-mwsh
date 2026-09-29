import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/purchase/po/po-deletion-audit.service";
import { deletionAuditQueries } from "@/features/purchase/po/po-deletion-audit.queries";

const row = { id: "09f48792-6948-4b57-bfab-5b8fa029ee2c", po_slug: "draft", po_number: null, po_version: 1, actor_email: "user@test.local", reason: null, category: "LOCAL", supplier_name: "Supplier", created_at: "2026-09-29T00:00:00.000Z" };
beforeEach(() => { vi.mocked(apiFetch).mockReset(); });
describe("PO deletion audit transport and queries", () => {
    it("maps list parameters and parses dates", async () => {
        vi.mocked(apiFetch).mockResolvedValue({ items: [row], total: 1, page: 1, take: 20, query: { page: 1, take: 20 } });
        const response = await service.list({ page: 1, take: 20, search: " draft " });
        expect(apiFetch).toHaveBeenCalledWith("/purchase/po/deleted-drafts", { searchParams: { page: 1, take: 20, search: "draft" } });
        expect(response.items[0]?.created_at).toBeInstanceOf(Date);
    });
    it("encodes detail paths and parses snapshots", async () => {
        vi.mocked(apiFetch).mockResolvedValue({ ...row, snapshot: { items: [] } });
        expect((await service.detail("unsafe/id")).snapshot).toEqual({ items: [] });
        expect(apiFetch).toHaveBeenCalledWith("/purchase/po/deleted-drafts/unsafe%2Fid");
    });
    it("rejects invalid responses and propagates API errors", async () => {
        vi.mocked(apiFetch).mockResolvedValue({ ...row, created_at: "invalid" });
        await expect(service.detail(row.id)).rejects.toThrow();
        const error = new Error("Forbidden");
        vi.mocked(apiFetch).mockRejectedValue(error);
        await expect(service.detail(row.id)).rejects.toThrow("Forbidden");
    });
    it("isolates list/detail keys and fetches through the shared factory", async () => {
        const query = { page: 2, take: 20 };
        expect(deletionAuditQueries.list(query).queryKey).toEqual(["purchase-po", "deleted-drafts", "list", query]);
        expect(deletionAuditQueries.detail(row.id).queryKey).not.toEqual(deletionAuditQueries.list(query).queryKey);
        vi.mocked(apiFetch).mockResolvedValue(row);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.fetchQuery(deletionAuditQueries.detail(row.id));
        expect(apiFetch).toHaveBeenCalledTimes(1);
        client.clear();
    });
});
