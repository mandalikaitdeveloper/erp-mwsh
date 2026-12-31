// T16 (ui.md U6): the supplier options and the preview of the panel "Ubah Supplier". The preview keys on its whole input and
// reads again each time (staleTime 0); the options send line_slugs as a comma list.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestSupplierChangePreviewDTO } from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";

const optionsMock = vi.fn();
const previewMock = vi.fn();
vi.mock("@/features/purchase/po/supplier-change/supplier-change.service", () => ({
    supplierOptions: (...args: unknown[]) => optionsMock(...args),
    previewSupplierChange: (...args: unknown[]) => previewMock(...args),
}));

import { SUPPLIER_CHANGE_KEY, supplierChangeQueries } from "@/features/purchase/po/supplier-change/supplier-change.queries";

const BODY: RequestSupplierChangePreviewDTO = { expected_version: 3, supplier_slug: "sinar", lines: [{ line_slug: "line-a", quantity: 3000 }], target: { kind: "NEW" } };
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

beforeEach(() => {
    optionsMock.mockReset();
    previewMock.mockReset();
});

describe("supplier change query factory", () => {
    it("nests every key under the feature root", () => {
        expect(supplierChangeQueries.supplierOptions("po-a", ["line-a"]).queryKey[0]).toBe(SUPPLIER_CHANGE_KEY);
        expect(supplierChangeQueries.preview("po-a", BODY).queryKey[0]).toBe(SUPPLIER_CHANGE_KEY);
    });

    it("sends line_slugs as a comma list, and none for every line", async () => {
        optionsMock.mockResolvedValue({ line_count: 2, suppliers: [] });
        const client = newClient();

        await client.query(supplierChangeQueries.supplierOptions("po-a", ["line-a", "line-b"]));
        await client.query(supplierChangeQueries.supplierOptions("po-a", undefined));

        expect(optionsMock.mock.calls).toEqual([["po-a", { line_slugs: "line-a,line-b" }], ["po-a", {}]]);
    });

    it("splits the options key by the PO and the lines", () => {
        const key = supplierChangeQueries.supplierOptions("po-a", ["line-a"]).queryKey;
        expect(supplierChangeQueries.supplierOptions("po-a", ["line-b"]).queryKey).not.toEqual(key);
        expect(supplierChangeQueries.supplierOptions("po-b", ["line-a"]).queryKey).not.toEqual(key);
        expect(supplierChangeQueries.supplierOptions("po-a", undefined).queryKey).not.toEqual(key);
    });

    it("keys the preview on the whole input, so a changed input is a new read", () => {
        const key = supplierChangeQueries.preview("po-a", BODY).queryKey;
        expect(supplierChangeQueries.preview("po-a", { ...BODY }).queryKey).toEqual(key);
        expect(supplierChangeQueries.preview("po-a", { ...BODY, supplier_slug: "mekar" }).queryKey).not.toEqual(key);
        expect(supplierChangeQueries.preview("po-a", { ...BODY, target: { kind: "EXISTING", slug: "po-b", expected_version: 2 } }).queryKey).not.toEqual(key);
        expect(supplierChangeQueries.preview("po-a", { ...BODY, lines: [{ line_slug: "line-a", quantity: 2000 }] }).queryKey).not.toEqual(key);
        expect(supplierChangeQueries.preview("po-b", BODY).queryKey).not.toEqual(key);
    });

    it("U6: the preview reads again each time (staleTime 0) and sends the input once per read", async () => {
        previewMock.mockResolvedValue({ drafts: [], lines: [], targets: [], blockers: [], warnings: [] });
        const client = newClient();
        const options = supplierChangeQueries.preview("po-a", BODY);

        expect(options.staleTime).toBe(0);
        await client.query(options);
        await client.query(options);

        expect(previewMock.mock.calls).toEqual([["po-a", BODY], ["po-a", BODY]]);
    });
});
