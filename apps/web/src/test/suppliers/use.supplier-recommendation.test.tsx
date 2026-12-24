/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { useSupplierActions, useSupplierForm } from "@/features/suppliers/use.supplier";
import { useFragranceActions, useFragranceForm } from "@/features/suppliers/fragrance/use.fragrance";
import { useSupplierImportActions } from "@/features/suppliers/import/use.import";
import { useFragranceImportActions } from "@/features/suppliers/fragrance/import/use.import";
import * as supplierService from "@/features/suppliers/supplier.service";
import * as fragranceService from "@/features/suppliers/fragrance/fragrance.service";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "../forecast/recommendation/recommendation-reads";

const { serviceMock } = vi.hoisted(() => ({
    serviceMock: () => ({
        list: vi.fn(),
        detail: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        softDelete: vi.fn(),
        restore: vi.fn(),
        clean: vi.fn(),
        exportRows: vi.fn(),
        exportCsv: vi.fn(),
        exportReportCsv: vi.fn(),
        report: vi.fn(),
    }),
}));
vi.mock("@/features/suppliers/supplier.service", () => serviceMock());
vi.mock("@/features/suppliers/fragrance/fragrance.service", () => serviceMock());
vi.mock("@/features/suppliers/import/import.service", () => ({ preview: vi.fn(), getPreview: vi.fn(), execute: vi.fn(), getStatus: vi.fn() }));
vi.mock("@/features/suppliers/fragrance/import/import.service", () => ({ preview: vi.fn(), getPreview: vi.fn(), execute: vi.fn(), getStatus: vi.fn() }));

const SLUG = "pt-wangi-abadi";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

async function setup<T>(useHook: () => T) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const reads = observeRecommendationReads(client);
    await reads.ready();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={createStore()}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>
    );
    return { ...renderHook(useHook, { wrapper }), reads };
}

// A supplier link change moves which RM items a unit holds and their supplier fields, so the unit,
// its fingerprint, its history, the Sheet list, and the Kandidat WO totals change (BR14b, BR22).
describe("Supplier writers refresh the Recommendation reads (T19)", () => {
    it.each([
        ["supplier", supplierService, () => useSupplierForm()],
        ["fragrance supplier", fragranceService, () => useFragranceForm()],
    ] as const)("a %s update fetches the unit, history, Sheet list, and totals again", async (_name, service, useHook) => {
        vi.mocked(service.update).mockResolvedValueOnce({} as never);
        const { result, reads } = await setup(useHook);

        await act(async () => { await result.current.update.mutateAsync({ slug: SLUG, body: {} }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it.each([
        ["supplier remove", () => vi.mocked(supplierService.softDelete).mockResolvedValueOnce({ deleted: true }), () => useSupplierActions(), "remove"],
        ["supplier restore", () => vi.mocked(supplierService.restore).mockResolvedValueOnce({ restored: true }), () => useSupplierActions(), "restore"],
        ["fragrance supplier remove", () => vi.mocked(fragranceService.softDelete).mockResolvedValueOnce({ deleted: true }), () => useFragranceActions(), "remove"],
        ["fragrance supplier restore", () => vi.mocked(fragranceService.restore).mockResolvedValueOnce({ restored: true }), () => useFragranceActions(), "restore"],
    ] as const)("a successful %s fetches the Recommendation reads again", async (_name, arrange, useHook, action) => {
        arrange();
        const { result, reads } = await setup(useHook);

        await act(async () => { await result.current[action].mutateAsync(SLUG); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a failed supplier remove fetches no Recommendation read again", async () => {
        vi.mocked(supplierService.softDelete).mockRejectedValueOnce(new ApiClientError(409, "Supplier masih dipakai"));
        const { result, reads } = await setup(() => useSupplierActions());

        await act(async () => { await expect(result.current.remove.mutateAsync(SLUG)).rejects.toThrow(); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    it("the supplier import refresh fetches the Recommendation reads again after the job ends", async () => {
        const { result, reads } = await setup(() => useSupplierImportActions());

        await act(async () => { await result.current.invalidateSuppliers(); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("the fragrance supplier import refresh fetches the Recommendation reads again after the job ends", async () => {
        const { result, reads } = await setup(() => useFragranceImportActions());

        await act(async () => { await result.current.invalidateFragrance(); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });
});
