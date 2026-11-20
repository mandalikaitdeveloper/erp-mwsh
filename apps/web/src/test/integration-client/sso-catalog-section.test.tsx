/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ResponseSsoCatalogDTO } from "@erp/shared/integration/client/catalog/catalog.schema";
import { currentUserAtom } from "@/features/auth/auth.store";

const ssoCatalogMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(), createKey: vi.fn(),
    updateSso: vi.fn(), createSsoSecret: vi.fn(), revokeSsoSecret: vi.fn(), stockLocationOptions: vi.fn(),
    previewSsoCatalog: vi.fn(), applySsoCatalog: vi.fn(),
    ssoCatalog: (...args: unknown[]) => ssoCatalogMock(...args),
}));
const downloadMock = vi.fn();
vi.mock("@/features/integration-client/components/sso-catalog.file", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/integration-client/components/sso-catalog.file")>();
    return { ...actual, downloadSsoCatalogFile: (...args: unknown[]) => downloadMock(...args) };
});

import { SsoCatalogSection } from "@/features/integration-client/components/sso-catalog-section";

const catalog: ResponseSsoCatalogDTO = {
    catalog_version: 5,
    catalog_updated_at: new Date("2026-11-20T03:15:00Z"),
    permissions: [
        { key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view", depends_on: [], retired_at: null },
        { key: "ecommerce:order:refund", description: "Refund order", group: "Order", level: "full", depends_on: ["ecommerce:order:read"], retired_at: null },
        { key: "ecommerce:old:read", description: "Izin lama", group: "Lama", level: "view", depends_on: [], retired_at: new Date("2026-11-19T00:00:00Z") },
    ],
};

function show(permissions: string[]) {
    const store = createStore();
    // is_system false: the bypass would show every control and prove nothing (L054).
    store.set(currentUserAtom, {
        id: "u1", email: "u@test.local", status: "ACTIVE", role: "staff", permissions, is_system: false,
        profile: { first_name: "U", last_name: null, photo: null },
    });
    render(
        <Provider store={store}>
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <SsoCatalogSection code="ecommerce" name="E-commerce" />
            </QueryClientProvider>
        </Provider>,
    );
}

beforeEach(() => { ssoCatalogMock.mockReset(); downloadMock.mockReset(); });

describe("SsoCatalogSection", () => {
    test("shows the summary line and one row per key, with the retired badge (AC38, AC44)", async () => {
        ssoCatalogMock.mockResolvedValue(catalog);
        show(["system:integration:read"]);

        expect(await screen.findByText(/2 aktif · 1 tidak dipakai lagi · diperbarui/)).toBeTruthy();
        expect(screen.getByText("ecommerce:order:refund")).toBeTruthy();
        expect(screen.getByText("Refund order")).toBeTruthy();
        expect(screen.getByText("Tidak dipakai lagi")).toBeTruthy();
        expect(screen.getAllByText("Aktif")).toHaveLength(2);
        expect(ssoCatalogMock.mock.calls).toEqual([["ecommerce"]]);
    });

    test("an empty catalog shows the empty state (AC46)", async () => {
        ssoCatalogMock.mockResolvedValue({ catalog_version: 0, catalog_updated_at: null, permissions: [] });
        show(["system:integration:manage"]);

        expect(await screen.findByText(/Belum ada katalog izin\. Upload file katalog dari aplikasi ini/)).toBeTruthy();
        expect((screen.getByRole("button", { name: /Unduh katalog/ }) as HTMLButtonElement).disabled).toBe(true);
        expect(screen.getByRole("button", { name: /Upload katalog/ })).toBeTruthy();
    });

    test("a load error shows Coba lagi, which reads the catalog again", async () => {
        ssoCatalogMock.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(catalog);
        show(["system:integration:read"]);

        expect(await screen.findByText("Katalog izin tidak bisa dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(await screen.findByText("Refund order")).toBeTruthy();
        expect(ssoCatalogMock).toHaveBeenCalledTimes(2);
    });

    test("a reader can download but sees no Upload katalog button", async () => {
        ssoCatalogMock.mockResolvedValue(catalog);
        show(["system:integration:read"]);
        await screen.findByText("Refund order");

        expect(screen.queryByRole("button", { name: /Upload katalog/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: /Unduh katalog/ }));
        await waitFor(() => expect(downloadMock).toHaveBeenCalledWith("ecommerce", catalog));
    });

    test("a manager sees Upload katalog and it opens the dialog", async () => {
        ssoCatalogMock.mockResolvedValue(catalog);
        class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
        globalThis.ResizeObserver = ResizeObserverMock;
        show(["system:integration:read", "system:integration:manage"]);
        await screen.findByText("Refund order");

        fireEvent.click(screen.getByRole("button", { name: /Upload katalog/ }));
        expect(await screen.findByText("Upload katalog izin — E-commerce")).toBeTruthy();
    });
});
