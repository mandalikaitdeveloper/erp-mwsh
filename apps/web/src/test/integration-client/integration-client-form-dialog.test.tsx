/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import { ApiClientError } from "@/lib/api";

const optionsMock = vi.fn();
const updateMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), suspend: vi.fn(), activate: vi.fn(), createKey: vi.fn(), revokeKey: vi.fn(),
    update: (...args: unknown[]) => updateMock(...args),
    stockLocationOptions: (...args: unknown[]) => optionsMock(...args),
}));

// jsdom tidak punya ResizeObserver (dipakai primitif dialog) dan scrollIntoView (dipakai cmdk).
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

import { IntegrationClientFormDialog } from "@/features/integration-client/components/integration-client-form-dialog";

const baseClient: ResponseIntegrationClientDetailDTO = {
    code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
    active_key_count: 1, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: new Date("2026-10-15T00:00:00Z"), updated_at: new Date("2026-10-15T00:00:00Z"), api_keys: [], stock_outlets: [],
    sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [], sso_backchannel_logout_uri: null,
    sso_launch_url: null, sso_secrets: [],
};
const stockClient: ResponseIntegrationClientDetailDTO = {
    ...baseClient, scopes: ["integration:stock:write"], stock_outlets: [{ code: "MKG", name: "Mandalika Kemang" }],
};

function renderDialog(client: ResponseIntegrationClientDetailDTO) {
    return render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <IntegrationClientFormDialog client={client} open onOpenChange={() => {}} />
    </QueryClientProvider></Provider>);
}

beforeEach(() => { optionsMock.mockReset(); updateMock.mockReset(); });

describe("IntegrationClientFormDialog (review M8)", () => {
    test("a background refetch of the client does not overwrite what the admin is typing", () => {
        const qc = new QueryClient();
        const tree = (client: ResponseIntegrationClientDetailDTO) => (
            <Provider store={createStore()}><QueryClientProvider client={qc}>
                <IntegrationClientFormDialog client={client} open onOpenChange={() => {}} />
            </QueryClientProvider></Provider>
        );
        const { rerender } = render(tree(baseClient));
        const name = () => document.querySelector<HTMLInputElement>("input[name=name]")!;
        expect(name().value).toBe("POS");
        fireEvent.change(name(), { target: { value: "POS yang sedang diketik" } });
        // refetch: referensi objek baru, last_used_at berubah (POS aktif memanggil API tiap menit)
        rerender(tree({ ...baseClient, last_used_at: new Date("2026-10-15T01:00:00Z"), scopes: [...baseClient.scopes] }));
        expect(name().value).toBe("POS yang sedang diketik");
    });

    test("shows six flat scope check boxes and an unticked PO group without its categories, for a catalog client", () => {
        render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}>
            <IntegrationClientFormDialog client={baseClient} open onOpenChange={() => {}} />
        </QueryClientProvider></Provider>);

        const boxes = screen.getAllByRole("checkbox");
        expect(boxes).toHaveLength(7);
        expect(screen.getByRole("checkbox", { name: /Gudang \(baca\)/ }).getAttribute("aria-checked")).toBe("false");
        expect(screen.getByRole("checkbox", { name: /^Outlet \(baca\)/ }).getAttribute("aria-checked")).toBe("false");
        expect(screen.getByRole("checkbox", { name: /Grup forecast FG \(baca\)/ }).getAttribute("aria-checked")).toBe("false");
        const write = screen.getByRole("checkbox", { name: /Dokumen stok \(tulis\)/ });
        expect(write.getAttribute("aria-checked")).toBe("false");
        expect(screen.getByRole("checkbox", { name: /Purchase order \(baca\)/ }).getAttribute("aria-checked")).toBe("false");
        expect(screen.queryByRole("checkbox", { name: "Fragrance" })).toBeNull();
    });

    test("the outlet picker shows only while the stock write scope is ticked; it loads the first 20 results", async () => {
        optionsMock.mockResolvedValue({ items: [
            { code: "MKG", name: "Mandalika Kemang", assigned_client_code: null },
            { code: "BSD", name: "Mandalika BSD", assigned_client_code: "pos_uji" },
        ], total: 2, page: 1, take: 20 });
        renderDialog(baseClient);

        expect(screen.queryByText("Outlet stok")).toBeNull();
        fireEvent.click(screen.getByRole("checkbox", { name: /Dokumen stok \(tulis\)/ }));
        fireEvent.click(await screen.findByRole("combobox", { name: /Outlet stok/ }));

        expect(await screen.findByText("MKG — Mandalika Kemang")).toBeTruthy();
        expect(optionsMock.mock.calls[0]).toEqual([{ page: 1, take: 20 }]);
        const taken = await screen.findByRole("option", { name: /BSD — Mandalika BSD/ });
        expect(taken.getAttribute("aria-disabled")).toBe("true");
        expect(taken.textContent).toContain("dipakai: pos_uji");
    });

    test("a failed outlet search shows an error with a retry, not an empty result", async () => {
        optionsMock.mockRejectedValueOnce(new ApiClientError(500, "Request gagal (500)", null));
        optionsMock.mockResolvedValueOnce({ items: [{ code: "MKG", name: "Mandalika Kemang", assigned_client_code: null }], total: 1, page: 1, take: 20 });
        renderDialog(stockClient);

        fireEvent.click(screen.getByRole("combobox", { name: /Outlet stok/ }));

        expect(await screen.findByText("Gagal memuat outlet.")).toBeTruthy();
        expect(screen.queryByText("Outlet tidak ditemukan")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(await screen.findByRole("option", { name: /MKG — Mandalika Kemang/ })).toBeTruthy();
        expect(optionsMock).toHaveBeenCalledTimes(2);
    });

    test("unticking the scope hides the picker and clears the chips", async () => {
        renderDialog(stockClient);

        expect(await screen.findByText("MKG — Mandalika Kemang")).toBeTruthy();
        fireEvent.click(screen.getByRole("checkbox", { name: /Dokumen stok \(tulis\)/ }));
        expect(screen.queryByText("MKG — Mandalika Kemang")).toBeNull();
        fireEvent.click(screen.getByRole("checkbox", { name: /Dokumen stok \(tulis\)/ }));

        expect(screen.getByRole("combobox", { name: /Outlet stok/ })).toBeTruthy();
        expect(screen.queryByText("MKG — Mandalika Kemang")).toBeNull();
    });

    test("a 409 for a taken outlet shows its message under the outlet picker", async () => {
        updateMock.mockRejectedValue(new ApiClientError(409, "Outlet sudah dipakai client lain: MKG", { code: "STOCK_LOCATION_ALREADY_ASSIGNED" }));
        renderDialog(stockClient);

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(screen.getByText("Outlet sudah dipakai client lain: MKG")).toBeTruthy());
        expect(updateMock.mock.calls[0]?.[1]).toMatchObject({ stock_outlet_codes: ["MKG"] });
    });

    describe("purchase order group (BR11)", () => {
        const category = (name: string) => screen.getByRole("checkbox", { name });

        test("AC5: ticking the group ticks Fragrance, Import, and Local, and Simpan sends the three scopes", async () => {
            updateMock.mockResolvedValue({ ...baseClient, scopes: ["integration:catalog:read"] });
            renderDialog(baseClient);

            fireEvent.click(screen.getByRole("checkbox", { name: /Purchase order \(baca\)/ }));

            for (const name of ["Fragrance", "Import", "Local"]) expect(category(name).getAttribute("aria-checked")).toBe("true");
            fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
            await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
            expect(updateMock.mock.calls[0]?.[1]).toMatchObject({
                scopes: ["integration:catalog:read", "integration:purchase-order:fragrance:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"],
            });
        });

        test("AC7: a ticked group with no category shows 'Pilih minimal 1 jenis PO' and sends nothing", async () => {
            renderDialog(baseClient);

            fireEvent.click(screen.getByRole("checkbox", { name: /Purchase order \(baca\)/ }));
            for (const name of ["Fragrance", "Import", "Local"]) fireEvent.click(category(name));
            fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

            expect(await screen.findByText("Pilih minimal 1 jenis PO")).toBeTruthy();
            expect(updateMock).not.toHaveBeenCalled();
        });

        test("AC8: a client with two PO categories opens with the group and exactly those categories ticked", () => {
            renderDialog({ ...baseClient, scopes: ["integration:catalog:read", "integration:purchase-order:import:read", "integration:purchase-order:local:read"] });

            expect(screen.getByRole("checkbox", { name: /Purchase order \(baca\)/ }).getAttribute("aria-checked")).toBe("true");
            expect(category("Fragrance").getAttribute("aria-checked")).toBe("false");
            expect(category("Import").getAttribute("aria-checked")).toBe("true");
            expect(category("Local").getAttribute("aria-checked")).toBe("true");
        });
    });
});
