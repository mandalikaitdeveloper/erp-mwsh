import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as supplierService from "@/features/suppliers/supplier.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("supplierService.list", () => {
    it("GETs /suppliers with only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await supplierService.list({ search: "kimia", page: 1, take: 25, trash: false });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers", {
            searchParams: expect.objectContaining({
                search: "kimia",
                page: 1,
                take: 25,
                trash: undefined,
            }),
        });
    });

    it("forwards trash:true", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await supplierService.list({ trash: true });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ trash: true });
    });

    it("forwards source to the supplier master lookup", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 50 } as never);

        await supplierService.list({ source: "IMPORT", take: 50 });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers", {
            searchParams: expect.objectContaining({ source: "IMPORT", take: 50 }),
        });
    });
});

describe("supplierService.create / update", () => {
    it("POSTs /suppliers with the body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pt-kimia" } as never);

        await supplierService.create({ name: "PT Kimia", source: "LOCAL", currency: "IDR" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers", {
            method: "POST",
            json: { name: "PT Kimia", source: "LOCAL", currency: "IDR" },
        });
    });

    it("PUTs /suppliers/:slug with a partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pt-kimia" } as never);

        await supplierService.update("pt-kimia", { country: "China" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/pt-kimia", {
            method: "PUT",
            json: { country: "China" },
        });
    });
});

describe("supplierService trash lifecycle (against route SOURCE, not the doc)", () => {
    it("soft-deletes via DELETE /suppliers/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);

        await supplierService.softDelete("pt-kimia");

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/pt-kimia", { method: "DELETE" });
    });

    it("restores via POST /suppliers/:slug/restore (not PATCH /restore/:slug)", async () => {
        apiFetchMock.mockResolvedValueOnce({ restored: true } as never);

        await supplierService.restore("pt-kimia");

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/pt-kimia/restore", { method: "POST" });
    });

    it("cleans trash via DELETE /suppliers/trash/clean (not /clean)", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 3 } as never);

        await supplierService.clean();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/trash/clean", { method: "DELETE" });
    });
});

describe("supplierService.exportCsv", () => {
    it("GETs /suppliers/export as a blob with filter params, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await supplierService.exportCsv({ search: "kimia", page: 2, take: 25, trash: true });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/suppliers/export", {
            searchParams: expect.objectContaining({
                search: "kimia",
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

        const res = await supplierService.exportCsv();

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/suppliers/export", expect.any(Object));
        expect(res).toBe(blob);
    });

    it("forwards visibleColumns onto the export request", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await supplierService.exportCsv({ search: "kimia", visibleColumns: "slug,name,phone" });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/suppliers/export", {
            searchParams: expect.objectContaining({ visibleColumns: "slug,name,phone" }),
            headers: { Accept: "text/csv" },
        });
    });
});

describe("supplierService.exportRows", () => {
    it("GETs /suppliers/export/print with filter params, dropping pagination", async () => {
        apiFetchMock.mockResolvedValueOnce({ columns: [], rows: [] } as never);

        await supplierService.exportRows({ search: "kimia", page: 2, take: 25, trash: true });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/export/print", {
            searchParams: expect.objectContaining({
                search: "kimia",
                trash: true,
                page: undefined,
                take: undefined,
            }),
        });
    });

    it("defaults to no filters and returns columns+rows", async () => {
        const data = {
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "pt-kimia", name: "PT Kimia" }],
        };
        apiFetchMock.mockResolvedValueOnce(data as never);

        const res = await supplierService.exportRows();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/export/print", expect.any(Object));
        expect(res).toEqual(data);
    });

    it("forwards visibleColumns filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ columns: [], rows: [] } as never);

        await supplierService.exportRows({ visibleColumns: "slug,name,phone" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/export/print", {
            searchParams: expect.objectContaining({ visibleColumns: "slug,name,phone" }),
        });
    });
});
