/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const ssoCatalogMock = vi.fn();
const previewMock = vi.fn();
const applyMock = vi.fn();
const notifyMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(),
    createKey: vi.fn(), revokeKey: vi.fn(), stockLocationOptions: vi.fn(), updateSso: vi.fn(),
    createSsoSecret: vi.fn(), revokeSsoSecret: vi.fn(),
    ssoCatalog: (...args: unknown[]) => ssoCatalogMock(...args),
    previewSsoCatalog: (...args: unknown[]) => previewMock(...args),
    applySsoCatalog: (...args: unknown[]) => applyMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => notifyMock };
});

import { useFormIntegrationSsoCatalog, useIntegrationSsoCatalog } from "@/features/integration-client/use.integration-client";

const manifest = { format: 1 as const, app: "ecommerce", permissions: [] };

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { invalidate, wrapper };
}

beforeEach(() => { ssoCatalogMock.mockReset(); previewMock.mockReset(); applyMock.mockReset(); notifyMock.mockReset(); });

describe("SSO catalog hooks", () => {
    test("read hook fetches the catalog of the client", async () => {
        ssoCatalogMock.mockResolvedValue({ catalog_version: 2, catalog_updated_at: null, permissions: [] });
        const { wrapper } = setup();
        const { result } = renderHook(() => useIntegrationSsoCatalog("ecommerce", true), { wrapper });
        await waitFor(() => expect(result.current.catalog?.catalog_version).toBe(2));
        expect(ssoCatalogMock.mock.calls).toEqual([["ecommerce"]]);
    });

    test("read hook sends no request while it is disabled", async () => {
        const { wrapper } = setup();
        renderHook(() => useIntegrationSsoCatalog("ecommerce", false), { wrapper });
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
        expect(ssoCatalogMock).not.toHaveBeenCalled();
    });

    test("preview calls the service and writes no cache", async () => {
        previewMock.mockResolvedValue({ catalog_version: 2, unchanged: false });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormIntegrationSsoCatalog(), { wrapper });
        await act(async () => { await result.current.preview.mutateAsync({ code: "ecommerce", manifest }); });
        expect(previewMock.mock.calls).toEqual([["ecommerce", manifest]]);
        expect(invalidate).not.toHaveBeenCalled();
    });

    test("apply sends the catalog_version and invalidates the client root key and the permission catalog", async () => {
        applyMock.mockResolvedValue({ catalog_version: 3, unchanged: false });
        const { invalidate, wrapper } = setup();
        const { result } = renderHook(() => useFormIntegrationSsoCatalog(), { wrapper });
        await act(async () => { await result.current.apply.mutateAsync({ code: "ecommerce", name: "E-commerce", body: { manifest, catalog_version: 2 } }); });
        expect(applyMock.mock.calls).toEqual([["ecommerce", { manifest, catalog_version: 2 }]]);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["integration-client"], type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["rbac.permission"], type: "all" });
        expect(notifyMock).toHaveBeenCalledWith({ title: "Integrasi API", message: "Katalog izin E-commerce diperbarui." });
    });

    test("a 409 and a 422 reach the caller as ApiClientError", async () => {
        const { ApiClientError } = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
        applyMock.mockRejectedValueOnce(new ApiClientError(409, "Katalog berubah", {}));
        previewMock.mockRejectedValueOnce(new ApiClientError(422, "File ditolak", { details: [] }));
        const { wrapper } = setup();
        const { result } = renderHook(() => useFormIntegrationSsoCatalog(), { wrapper });
        const applyError = await act(async () => result.current.apply.mutateAsync({ code: "ecommerce", name: "E-commerce", body: { manifest, catalog_version: 1 } }).catch((e: unknown) => e));
        const previewError = await act(async () => result.current.preview.mutateAsync({ code: "ecommerce", manifest }).catch((e: unknown) => e));
        expect(applyError).toBeInstanceOf(ApiClientError);
        expect((applyError as { status: number }).status).toBe(409);
        expect((previewError as { status: number }).status).toBe(422);
    });
});
