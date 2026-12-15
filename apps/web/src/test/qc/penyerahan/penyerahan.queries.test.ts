import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({
    list: vi.fn(async () => ({ items: [], total: 0, page: 1, take: 50, query: {} })),
    detail: vi.fn(async () => ({ slug: "pyr-a" })),
    printData: vi.fn(async () => ({ penyerahan_number: "QCP-1" })),
}));

import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { PENYERAHAN_LIST_TAKE, penyerahanQueries, qcPenyerahanKeys } from "@/features/qc/penyerahan/penyerahan.queries";

afterEach(() => {
    vi.clearAllMocks();
});

describe("qcPenyerahanKeys", () => {
    it("roots every key at qc.penyerahan and separates list, detail, and print data", () => {
        expect(qcPenyerahanKeys.all).toEqual(["qc.penyerahan"]);
        expect(qcPenyerahanKeys.lists()).toEqual(["qc.penyerahan", "list"]);
        expect(qcPenyerahanKeys.list({ status: "DRAFT" })).toEqual(["qc.penyerahan", "list", { status: "DRAFT" }]);
        expect(qcPenyerahanKeys.detail("pyr-a")).toEqual(["qc.penyerahan", "detail", "pyr-a"]);
        expect(qcPenyerahanKeys.printData("pyr-a")).toEqual(["qc.penyerahan", "print-data", "pyr-a"]);
    });
});

describe("penyerahanQueries", () => {
    it("pages the list at take 50 (ADR 0026) and caches it under the list key", async () => {
        const client = new QueryClient();
        const query = { page: 2, status: "POSTED" as const, destination_kind: "FG" as const, search: "QCP" };

        await client.fetchQuery(penyerahanQueries.list(query));

        expect(PENYERAHAN_LIST_TAKE).toBe(50);
        expect(penyerahanService.list).toHaveBeenCalledWith({ ...query, take: 50 });
        expect(client.getQueryData(["qc.penyerahan", "list", { ...query, take: 50 }])).toBeDefined();
    });

    it("keeps the factory default staleTime: the list sets none (ui.md)", () => {
        expect(penyerahanQueries.list({ page: 1 }).staleTime).toBeUndefined();
        expect(penyerahanQueries.detail("pyr-a").staleTime).toBeUndefined();
        expect(penyerahanQueries.printData("pyr-a").staleTime).toBeUndefined();
    });

    it("fetches the detail and the print data through the service with the slug", async () => {
        const client = new QueryClient();

        await client.fetchQuery(penyerahanQueries.detail("pyr-a"));
        await client.fetchQuery(penyerahanQueries.printData("pyr-a"));

        expect(penyerahanService.detail).toHaveBeenCalledWith("pyr-a");
        expect(penyerahanService.printData).toHaveBeenCalledWith("pyr-a");
        expect(client.getQueryData(["qc.penyerahan", "detail", "pyr-a"])).toBeDefined();
        expect(client.getQueryData(["qc.penyerahan", "print-data", "pyr-a"])).toBeDefined();
    });
});
