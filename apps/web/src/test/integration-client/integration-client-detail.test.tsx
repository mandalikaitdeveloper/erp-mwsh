/** @vitest-environment jsdom */
import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import type { ReactNode } from "react";
import type { ResponseIntegrationClientDetailDTO } from "@erp/shared/integration/client/client.schema";
import { currentUserAtom } from "@/features/auth/auth.store";

const client: ResponseIntegrationClientDetailDTO = {
    code: "pos_mandalika", name: "POS Mandalika", domain: null, description: null, scopes: ["integration:stock:write"], status: "ACTIVE",
    active_key_count: 0, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: new Date("2026-10-15T00:00:00Z"), updated_at: new Date("2026-10-15T00:00:00Z"), api_keys: [],
    stock_outlets: [{ code: "BSD", name: "Mandalika BSD" }, { code: "MKG", name: "Mandalika Kemang" }],
    sso_enabled: false, sso_access_permission: null, sso_redirect_uris: [], sso_backchannel_logout_uri: null,
    sso_launch_url: null, sso_secrets: [],
};

// FQ03: a component test mocks the feature hook module, the boundary below the component.
const mutation = () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, data: undefined });
vi.mock("@/features/integration-client/use.integration-client", () => ({
    useIntegrationClient: () => ({ client, isLoading: false, isError: false, error: null }),
    useActionIntegrationClient: () => ({ suspend: mutation(), activate: mutation(), createKey: mutation(), revokeKey: mutation(), createSsoSecret: mutation(), revokeSsoSecret: mutation() }),
    useFormIntegrationClient: () => ({ create: mutation(), update: mutation(), updateSso: mutation() }),
    useIntegrationStockLocationOptions: () => ({ options: [], isLoading: false, isFetching: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, Link: ({ children }: { children: ReactNode }) => <span>{children}</span> };
});

import { IntegrationClientDetail } from "@/features/integration-client/components/integration-client-detail";

describe("IntegrationClientDetail — outlets of the client (AC10, ui.md)", () => {
    test("a read-only user sees the outlet codes under \"Outlet stok\" and no edit button", async () => {
        const store = createStore();
        store.set(currentUserAtom, {
            id: "reader", email: "reader@test.local", status: "ACTIVE", role: "staff",
            permissions: ["system:integration:read"], is_system: false, profile: { first_name: "Reader", last_name: null, photo: null },
        });
        render(<Provider store={store}><IntegrationClientDetail code="pos_mandalika" /></Provider>);

        expect(await screen.findByText("Outlet stok")).toBeTruthy();
        expect(screen.getByText("BSD")).toBeTruthy();
        expect(screen.getByText("MKG")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Ubah/ })).toBeNull();
    });
});
