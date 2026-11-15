import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as rmService from "@/features/inventory/rm/rm.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("rmService.list", () => {
    it("GETs /inventory/rm projecting only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        await rmService.list({ page: 1, take: 25, trash: false });
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm", {
            searchParams: {
                category_slug: undefined,
                unit_slug: undefined,
                supplier_slug: undefined,
                search: undefined,
                sortBy: undefined,
                sortOrder: undefined,
                trash: undefined,
                page: 1,
                take: 25,
            },
        });
    });

    it("forwards the status filter, an exact SKU, and the sku sort key (IM1b, IM3)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1 } as never);
        await rmService.list({ status: "DISCONTINUE", sku: "RM-001", sortBy: "sku", take: 1 });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/rm", { searchParams: expect.objectContaining({ status: "DISCONTINUE", sku: "RM-001", sortBy: "sku", take: 1 }) }],
        ]);
    });

    it("drops the removed pair filters from the wire", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 1 } as never);
        await rmService.list({ take: 1 });
        const [, options] = apiFetchMock.mock.calls[0];
        expect(Object.keys(options?.searchParams ?? {})).not.toContain("paired");
        expect(Object.keys(options?.searchParams ?? {})).not.toContain("barcode");
    });

    it("forwards trash:true and slug filters", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        await rmService.list({ trash: true, category_slug: "fragrance", supplier_slug: "pt-x" });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/inventory/rm",
            expect.objectContaining({
                searchParams: expect.objectContaining({
                    trash: true,
                    category_slug: "fragrance",
                    supplier_slug: "pt-x",
                }),
            }),
        );
    });
});

describe("rmService.create", () => {
    it("POSTs /inventory/rm with body", async () => {
        const body = { name: "FO Rose", unit: "Kilogram", suppliers: [] };
        apiFetchMock.mockResolvedValueOnce({ slug: "fo-rose" } as never);
        await rmService.create(body as never);
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm", {
            method: "POST",
            json: body,
        });
    });
});

describe("rmService.update", () => {
    it("PUTs /inventory/rm/:slug with body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "edited" } as never);
        await rmService.update("fo-rose", { name: "Edited" });
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/fo-rose", {
            method: "PUT",
            json: { name: "Edited" },
        });
    });
});

describe("rmService.changeStatus (IM3, api.md kept endpoints)", () => {
    it("PATCHes /inventory/rm/status/:slug with the status in the body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fo-rose", status: "DISCONTINUE" } as never);

        await rmService.changeStatus("fo-rose", "DISCONTINUE");

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/rm/status/fo-rose", { method: "PATCH", json: { status: "DISCONTINUE" } }],
        ]);
    });
});

describe("rmService FG role (IM2, api.md New endpoints)", () => {
    const answer = { slug: "fo-rose", sku: "RM-1", name: "FO Rose", status: "ACTIVE", roles: ["RM", "FG"] };

    it("addFgRole POSTs the FG role fields to /inventory/rm/:slug/fg-role", async () => {
        apiFetchMock.mockResolvedValueOnce(answer);

        await expect(rmService.addFgRole("fo-rose", { size: 30, gender: "UNISEX" })).resolves.toEqual(answer);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/rm/fo-rose/fg-role", { method: "POST", json: { size: 30, gender: "UNISEX" } }],
        ]);
    });

    it("removeFgRole DELETEs /inventory/rm/:slug/fg-role", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...answer, roles: ["RM"] });

        await expect(rmService.removeFgRole("fo-rose")).resolves.toEqual({ ...answer, roles: ["RM"] });

        expect(apiFetchMock.mock.calls).toEqual([["/inventory/rm/fo-rose/fg-role", { method: "DELETE" }]]);
    });
});

describe("rmService trash lifecycle (slug-based, source-shaped returns)", () => {
    it("soft-delete DELETEs /:slug → {deleted:true}", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);
        const res = await rmService.softDelete("fo-rose");
        expect(res).toEqual({ deleted: true });
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/fo-rose", { method: "DELETE" });
    });

    it("restore PATCHes /restore/:slug → {restored:true}", async () => {
        apiFetchMock.mockResolvedValueOnce({ restored: true } as never);
        const res = await rmService.restore("fo-rose");
        expect(res).toEqual({ restored: true });
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/restore/fo-rose", { method: "PATCH" });
    });

    it("hard-delete DELETEs /force/:slug → {deleted:true}", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);
        const res = await rmService.hardDelete("fo-rose");
        expect(res).toEqual({ deleted: true });
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/force/fo-rose", { method: "DELETE" });
    });

    it("clean DELETEs /clean → {deleted:N}", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 5 } as never);
        const res = await rmService.clean();
        expect(res.deleted).toBe(5);
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/rm/clean", { method: "DELETE" });
    });
});

describe("rmService.exportCsv", () => {
    it("GETs /inventory/rm/export as a blob with filter params, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await rmService.exportCsv({ search: "kimia", category_slug: "solvent", page: 2, take: 25, trash: true });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/rm/export", {
            searchParams: expect.objectContaining({
                search: "kimia",
                category_slug: "solvent",
                trash: true,
                page: undefined,
                take: undefined,
            }),
            headers: { Accept: "text/csv" },
        });
    });

    it("defaults to no filters and returns the blob", async () => {
        const blob = new Blob(["a,b"]);
        apiFetchBlobMock.mockResolvedValueOnce(blob as never);

        const res = await rmService.exportCsv();

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/rm/export", expect.any(Object));
        expect(res).toBe(blob);
    });

    it("forwards visibleColumns when a column subset is requested", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await rmService.exportCsv({ visibleColumns: "slug,name,price,currency,priceIdr" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/rm/export", {
            searchParams: expect.objectContaining({
                visibleColumns: "slug,name,price,currency,priceIdr",
            }),
            headers: { Accept: "text/csv" },
        });
    });

    it("drops an empty visibleColumns so the BE exports all columns", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await rmService.exportCsv({ visibleColumns: "" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/rm/export", {
            searchParams: expect.objectContaining({ visibleColumns: undefined }),
            headers: { Accept: "text/csv" },
        });
    });
});
