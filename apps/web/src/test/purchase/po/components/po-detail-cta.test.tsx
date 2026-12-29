// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const held = vi.hoisted(() => ({ keys: new Set<string>() }));
const settingsMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    detail: vi.fn(),
    list: vi.fn(),
    getPurchaseSettings: (...args: unknown[]) => settingsMock(...args),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100 }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
    useNavigate: () => vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => held.keys.has(key),
        hasAny: (keys: string[]) => keys.some((key) => held.keys.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => held.keys.has(key)),
        isSuperAdmin: false,
        perms: [...held.keys],
    }),
}));
vi.mock("jotai", async (importOriginal) => ({ ...(await importOriginal<typeof import("jotai")>()), useSetAtom: () => vi.fn() }));
// PU3 T50: the detail mounts the document card and the approval progress (FQ03).
vi.mock("@/features/purchase/po/signed-document/use.signed-document", () => ({
    useApprovalProgress: () => ({ isPending: false, isError: false, data: { steps: [] }, refetch: vi.fn() }),
    useSignedDocuments: () => ({ isPending: true, isError: false, data: undefined, refetch: vi.fn() }),
    useActionSignedDocumentView: () => ({ view: vi.fn(), isPending: false }),
}));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";
import { buildPurchaseOrder } from "../fixtures";

function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>;
}

const draft = buildPurchaseOrder({ items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] });
const ACCESS_NOTE = "Anda tidak punya akses menerbitkan PO";

beforeEach(() => {
    settingsMock.mockReset();
    held.keys = new Set(["purchase:po:local:read", "purchase:po:local:write"]);
});

// flag on/off × publish yes/no, with `order` held (AC21, AC22, s1-F2, s3-F1)
describe("PO detail primary action by approval flag and publish key", () => {
    test.each([
        { flag: true, publish: true, label: "Ajukan Persetujuan", note: false },
        { flag: true, publish: false, label: "Ajukan Persetujuan", note: false },
        { flag: false, publish: true, label: "Terbitkan PO", note: false },
        { flag: false, publish: false, label: null, note: true },
    ])("flag on=$flag, publish key=$publish", async ({ flag, publish, label, note }) => {
        settingsMock.mockResolvedValue({ po_approval_enabled: flag });
        held.keys.add("purchase:po:local:order");
        if (publish) held.keys.add("purchase:po:local:publish");
        render(<PurchaseOrderDetail po={{ ...draft, status: "DRAFT", po_number: null }} />, { wrapper });
        if (label !== null) expect(await screen.findByRole("button", { name: label })).toBeDefined();
        else expect(await screen.findByText(ACCESS_NOTE)).toBeDefined();
        for (const other of ["Ajukan Persetujuan", "Terbitkan PO"]) {
            if (other !== label) expect(screen.queryByRole("button", { name: other })).toBeNull();
        }
        expect(screen.queryByText(ACCESS_NOTE) !== null).toBe(note);
    });

    test("without the order key neither action shows, whatever the flag and publish key say", async () => {
        settingsMock.mockResolvedValue({ po_approval_enabled: false });
        held.keys.add("purchase:po:local:publish");
        render(<PurchaseOrderDetail po={{ ...draft, status: "DRAFT", po_number: null }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Ajukan Persetujuan" })).toBeNull();
        expect(screen.queryByText(ACCESS_NOTE)).toBeNull();
    });

    test("while the mode is unknown the CTA is the fallback label but disabled", () => {
        settingsMock.mockReturnValue(new Promise(() => undefined));
        held.keys.add("purchase:po:local:order");
        render(<PurchaseOrderDetail po={{ ...draft, status: "DRAFT", po_number: null }} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan" }).hasAttribute("disabled")).toBe(true);
    });

    // CODE fe r2 F2: a failed settings read must not lock the user out. The detail shows the error and a
    // retry next to the disabled CTA; a successful retry enables the CTA with the server's mode.
    test("a failed settings read shows an error and a retry on the detail; retry enables the CTA", async () => {
        settingsMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ po_approval_enabled: false });
        held.keys.add("purchase:po:local:order");
        held.keys.add("purchase:po:local:publish");
        render(<PurchaseOrderDetail po={{ ...draft, status: "DRAFT", po_number: null }} />, { wrapper });

        expect(await screen.findByText("Gagal memuat pengaturan PO")).toBeDefined();
        expect(screen.getByRole("button", { name: "Ajukan Persetujuan" }).hasAttribute("disabled")).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));

        const publish = await screen.findByRole("button", { name: "Terbitkan PO" });
        expect(publish.hasAttribute("disabled")).toBe(false);
        expect(screen.queryByText("Gagal memuat pengaturan PO")).toBeNull();
    });
});

// PU3 T50 (AC29, BR21): the detail keeps "Ubah PO" enabled while a revision waits, with the amend key.
describe("PO detail Ubah PO with a waiting revision", () => {
    const waiting = {
        slug: "rev-1", type: "AMEND" as const, reason: "Salah input harga", requested_by: "a@test.local", requested_by_name: "Budi",
        requested_at: new Date("2026-12-30T02:10:00.000Z"), viewer_can_decide: false, viewer_can_withdraw: false,
    };

    test.each([{ pending_revision: waiting }, { pending_revision: null }])("the button is enabled (%j)", (patch) => {
        held.keys.add("purchase:po:local:amend");
        render(<PurchaseOrderDetail po={{ ...draft, status: "ORDERED", po_number: "POL20270110001", ...patch }} />, { wrapper });
        expect(screen.getByRole("button", { name: "Ubah PO" }).hasAttribute("disabled")).toBe(false);
    });

    test("without the amend key the button is absent", () => {
        render(<PurchaseOrderDetail po={{ ...draft, status: "ORDERED", po_number: "POL20270110001", pending_revision: waiting }} />, { wrapper });
        expect(screen.queryByRole("button", { name: "Ubah PO" })).toBeNull();
    });
});
