/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import { ApiClientError } from "@/lib/api";
import type { ResponseSsoCatalogPreviewDTO } from "@erp/shared/integration/client/catalog/catalog.schema";

// Radix primitives in the dialog read element sizes; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const previewMock = vi.fn();
const applyMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), revokeKey: vi.fn(), createKey: vi.fn(),
    updateSso: vi.fn(), createSsoSecret: vi.fn(), revokeSsoSecret: vi.fn(), ssoCatalog: vi.fn(), stockLocationOptions: vi.fn(),
    previewSsoCatalog: (...args: unknown[]) => previewMock(...args),
    applySsoCatalog: (...args: unknown[]) => applyMock(...args),
}));

import { SsoCatalogUploadDialog } from "@/features/integration-client/components/sso-catalog-upload-dialog";

const manifest = {
    format: 1,
    app: "ecommerce",
    permissions: [{ key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view", depends_on: [] }],
};
const item = (key: string, description: string) => ({ key, description, group: "Order", level: "view" as const, depends_on: [] });
const fields = { description: "Lihat order", group: "Order", level: "view" as const, depends_on: [] as string[] };
const changedPreview: ResponseSsoCatalogPreviewDTO = {
    catalog_version: 7,
    unchanged: false,
    added: [item("ecommerce:order:refund", "Refund order")],
    retired: [item("ecommerce:old:read", "Izin lama")],
    removed: [item("ecommerce:gone:read", "Izin dihapus")],
    revived: [item("ecommerce:back:read", "Izin kembali")],
    changed: [{ key: "ecommerce:order:read", old: fields, new: { ...fields, level: "manage", depends_on: ["ecommerce:base:read"] } }],
};

function setup(onClose = vi.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
        <Provider store={createStore()}>
            <QueryClientProvider client={qc}><SsoCatalogUploadDialog code="ecommerce" name="E-commerce" open onClose={onClose} /></QueryClientProvider>
        </Provider>,
    );
    return { onClose };
}
const pick = async (content: string, name = "katalog.json") => {
    const input = screen.getByLabelText("File katalog");
    await act(async () => { fireEvent.change(input, { target: { files: [new File([content], name, { type: "application/json" })] } }); });
};
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const previewIt = async () => { await act(async () => { fireEvent.click(button("Pratinjau")); }); };

beforeEach(() => { previewMock.mockReset(); applyMock.mockReset(); });

describe("SsoCatalogUploadDialog", () => {
    test("a file that is not JSON shows the message and keeps Pratinjau disabled (AC40)", async () => {
        setup();
        await pick("{ bukan json");

        expect(await screen.findByText("File bukan JSON yang valid.")).toBeTruthy();
        expect(button("Pratinjau").disabled).toBe(true);
        expect(previewMock).not.toHaveBeenCalled();
    });

    test("the preview shows the counts and the five lists, with a warning for retired keys (AC43, AC55)", async () => {
        previewMock.mockResolvedValue(changedPreview);
        setup();
        await pick(JSON.stringify(manifest));
        await previewIt();

        expect(await screen.findByText(/1 baru · 1 tidak dipakai lagi · 1 dihapus · 1 aktif kembali · 1 berubah/)).toBeTruthy();
        expect(previewMock.mock.calls).toEqual([["ecommerce", manifest]]);
        for (const title of ["Baru (1)", "Tidak dipakai lagi (1)", "Dihapus (1)", "Aktif kembali (1)", "Berubah (1)"]) {
            expect(screen.getByRole("heading", { name: title })).toBeTruthy();
        }
        for (const key of ["ecommerce:order:refund", "ecommerce:old:read", "ecommerce:gone:read", "ecommerce:back:read", "ecommerce:order:read"]) {
            expect(screen.getByText(key)).toBeTruthy();
        }
        expect(screen.getByText("Level: view → manage")).toBeTruthy();
        expect(screen.getByText("Butuh: — → ecommerce:base:read")).toBeTruthy();
        expect(screen.getByText(/1 izin tidak dipakai lagi\. Jabatan tetap menyimpannya/)).toBeTruthy();
        expect(button("Terapkan").disabled).toBe(false);
    });

    test("an equal file shows the no-change text and Terapkan stays disabled (AC47)", async () => {
        previewMock.mockResolvedValue({ catalog_version: 7, unchanged: true, added: [], retired: [], removed: [], revived: [], changed: [] });
        setup();
        await pick(JSON.stringify(manifest));
        await previewIt();

        expect(await screen.findByText("Katalog sama dengan yang tersimpan. Tidak ada yang perlu diterapkan.")).toBeTruthy();
        expect(button("Terapkan").disabled).toBe(true);
    });

    test("a 422 lists each key and reason and sends nothing to apply (AC39)", async () => {
        previewMock.mockRejectedValue(new ApiClientError(422, "Validation error", {
            details: [
                { key: "ecommerce:order:read", path: ["permissions", 0, "key"], message: "Key muncul lebih dari sekali" },
                { path: ["app"], message: "App harus sama dengan kode client (ecommerce)" },
            ],
        }));
        setup();
        await pick(JSON.stringify(manifest));
        await previewIt();

        expect(await screen.findByText("Key muncul lebih dari sekali")).toBeTruthy();
        expect(screen.getByText("ecommerce:order:read:")).toBeTruthy();
        expect(screen.getByText("App harus sama dengan kode client (ecommerce)")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Terapkan" })).toBeNull();
        expect(applyMock).not.toHaveBeenCalled();
    });

    test("Terapkan sends the manifest and the catalog_version of the preview, then closes (AC38)", async () => {
        previewMock.mockResolvedValue(changedPreview);
        applyMock.mockResolvedValue({ catalog_version: 8, unchanged: false, added: 1, retired: 1, removed: 1, revived: 1, changed: 1 });
        const { onClose } = setup();
        await pick(JSON.stringify(manifest));
        await previewIt();
        await screen.findByText("Baru (1)");
        await act(async () => { fireEvent.click(button("Terapkan")); });

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(applyMock.mock.calls).toEqual([["ecommerce", { manifest, catalog_version: 7 }]]);
    });

    test("a 409 shows the changed-meanwhile alert and Pratinjau ulang reads a new preview (AC48)", async () => {
        previewMock.mockResolvedValueOnce(changedPreview).mockResolvedValueOnce({ ...changedPreview, catalog_version: 9 });
        applyMock.mockRejectedValue(new ApiClientError(409, "Conflict"));
        const { onClose } = setup();
        await pick(JSON.stringify(manifest));
        await previewIt();
        await screen.findByText("Baru (1)");
        await act(async () => { fireEvent.click(button("Terapkan")); });

        expect(await screen.findByText("Katalog berubah sejak pratinjau. Pratinjau ulang sebelum menerapkan.")).toBeTruthy();
        expect(button("Terapkan").disabled).toBe(true);
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => { fireEvent.click(button("Pratinjau ulang")); });
        await waitFor(() => expect(previewMock).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(button("Terapkan").disabled).toBe(false));
        expect(screen.queryByText("Katalog berubah sejak pratinjau. Pratinjau ulang sebelum menerapkan.")).toBeNull();
    });
});
