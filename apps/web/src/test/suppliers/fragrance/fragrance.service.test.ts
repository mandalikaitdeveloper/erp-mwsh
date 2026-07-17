import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as fragranceService from "@/features/suppliers/fragrance/fragrance.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("fragranceService.list", () => {
    it("GETs /suppliers/fragrance with only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await fragranceService.list({ search: "aroma", page: 1, take: 25, trash: false });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance", {
            searchParams: expect.objectContaining({
                search: "aroma",
                page: 1,
                take: 25,
                trash: undefined,
            }),
        });
    });

    it("forwards trash:true", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await fragranceService.list({ trash: true });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ trash: true });
    });
});

describe("fragranceService.create / update", () => {
    it("POSTs /suppliers/fragrance with the body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pt-aroma" } as never);

        await fragranceService.create({ name: "PT Aroma", source: "LOCAL", currency: "IDR" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance", {
            method: "POST",
            json: { name: "PT Aroma", source: "LOCAL", currency: "IDR" },
        });
    });

    it("PUTs /suppliers/fragrance/:slug with a partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "pt-aroma" } as never);

        await fragranceService.update("pt-aroma", { country: "France" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/pt-aroma", {
            method: "PUT",
            json: { country: "France" },
        });
    });
});

describe("fragranceService trash lifecycle (against route SOURCE)", () => {
    it("soft-deletes via DELETE /suppliers/fragrance/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);

        await fragranceService.softDelete("pt-aroma");

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/pt-aroma", {
            method: "DELETE",
        });
    });

    it("restores via POST /suppliers/fragrance/:slug/restore", async () => {
        apiFetchMock.mockResolvedValueOnce({ restored: true } as never);

        await fragranceService.restore("pt-aroma");

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/pt-aroma/restore", {
            method: "POST",
        });
    });

    it("cleans trash via DELETE /suppliers/fragrance/trash/clean", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 3 } as never);

        await fragranceService.clean();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/trash/clean", {
            method: "DELETE",
        });
    });
});

describe("fragranceService.exportCsv", () => {
    it("GETs /suppliers/fragrance/export as a blob with filter params, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await fragranceService.exportCsv({ search: "melati", page: 2, take: 25, trash: true });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/suppliers/fragrance/export", {
            searchParams: expect.objectContaining({
                search: "melati",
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

        const res = await fragranceService.exportCsv();

        expect(apiFetchBlobMock).toHaveBeenCalledWith(
            "/suppliers/fragrance/export",
            expect.any(Object),
        );
        expect(res).toBe(blob);
    });
});

describe("fragranceService.exportRows", () => {
    it("GETs /suppliers/fragrance/export/print with filter params, dropping pagination", async () => {
        apiFetchMock.mockResolvedValueOnce({ columns: [], rows: [] } as never);

        await fragranceService.exportRows({ search: "melati", page: 2, take: 25, trash: true });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/export/print", {
            searchParams: expect.objectContaining({
                search: "melati",
                trash: true,
                page: undefined,
                take: undefined,
            }),
        });
    });

    it("defaults to no filters and returns columns+rows", async () => {
        const data = {
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "pt-aroma", name: "PT Aroma" }],
        };
        apiFetchMock.mockResolvedValueOnce(data as never);

        const res = await fragranceService.exportRows();

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/export/print", expect.any(Object));
        expect(res).toEqual(data);
    });

    it("forwards visibleColumns filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ columns: [], rows: [] } as never);

        await fragranceService.exportRows({ visibleColumns: "slug,name,phone" });

        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/fragrance/export/print", {
            searchParams: expect.objectContaining({ visibleColumns: "slug,name,phone" }),
        });
    });
});

describe("fragrance.schema re-export identity", () => {
    it("re-exports the supplier schema verbatim (same DTO contract)", async () => {
        const supplier = await import("@/features/suppliers/supplier.schema");
        const fragrance = await import("@/features/suppliers/fragrance/fragrance.schema");

        expect(fragrance.RequestFragranceSchema).toBe(supplier.RequestSupplierSchema);
        expect(fragrance.ResponseFragranceSchema).toBe(supplier.ResponseSupplierSchema);
        expect(fragrance.QueryFragranceSchema).toBe(supplier.QuerySupplierSchema);
        expect(fragrance.FRAGRANCE_SORT_KEYS).toBe(supplier.SUPPLIER_SORT_KEYS);
    });
});
