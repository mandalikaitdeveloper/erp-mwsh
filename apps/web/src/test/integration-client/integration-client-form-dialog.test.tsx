/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider, createStore } from "jotai";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";

vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(), createKey: vi.fn(), revokeKey: vi.fn(),
}));

// jsdom tidak punya ResizeObserver (dipakai primitif dialog).
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

import { IntegrationClientFormDialog } from "@/features/integration-client/components/integration-client-form-dialog";

const baseClient: ResponseIntegrationClientDTO = {
    code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
    active_key_count: 1, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: new Date("2026-10-15T00:00:00Z"), updated_at: new Date("2026-10-15T00:00:00Z"), api_keys: [],
};

describe("IntegrationClientFormDialog (review M8)", () => {
    test("a background refetch of the client does not overwrite what the admin is typing", () => {
        const qc = new QueryClient();
        const tree = (client: ResponseIntegrationClientDTO) => (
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

    test("shows the stock document write scope as a third check box, unticked for a catalog client", () => {
        render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}>
            <IntegrationClientFormDialog client={baseClient} open onOpenChange={() => {}} />
        </QueryClientProvider></Provider>);

        const boxes = screen.getAllByRole("checkbox");
        expect(boxes).toHaveLength(3);
        const write = screen.getByRole("checkbox", { name: /Dokumen stok \(tulis\)/ });
        expect(write.getAttribute("aria-checked")).toBe("false");
    });
});
