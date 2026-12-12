// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { buildLedgerPurchaseOrder } from "../fixtures";

// Radix measures dialog controls; jsdom has no ResizeObserver.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const grants = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (key: string) => grants.has(key),
        hasAny: (keys: string[]) => keys.some((key) => grants.has(key)),
        hasAll: (keys: string[]) => keys.every((key) => grants.has(key)),
        isSuperAdmin: false,
        perms: [...grants],
    }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: Record<string, string> }) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
    useNavigate: () => vi.fn(),
}));

const submit = vi.fn();
vi.mock("@/features/purchase/po/use.po", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/purchase/po/use.po")>()),
    // Only the payment save is faked: the service answer that confirms the payment.
    useFormPurchaseOrderPayment: () => ({
        status: "idle", error: null, reloadError: null, isSaving: false, attempt: null, postReplayRejection: null,
        firstSendFailure: null, resending: false, canResend: false, submit, resend: vi.fn(), checkData: vi.fn(), discard: vi.fn(), acknowledge: vi.fn(),
    }),
    useActionPurchaseOrderTermDocument: () => ({ upload: { mutate: vi.fn(), isPending: false } }),
    usePurchaseSettings: () => ({ poApprovalEnabled: true, isReady: true, isError: false, refetch: vi.fn() }),
}));

import { PurchaseOrderDetail } from "@/features/purchase/po/components/po-detail";

const order = () => ({
    ...buildLedgerPurchaseOrder({ status: "ORDERED", terms: [{ amount: 1000 }] }),
});
const BANNER = "Pembayaran tercatat. Cek PO Tracking produksi.";
const TRACKING = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite];

const renderPage = (po = order()) => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={queryClient}>
            <Provider store={createStore()}><PurchaseOrderDetail po={po} /></Provider>
        </QueryClientProvider>,
    );
    return po;
};
const recordPayment = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Catat Pembayaran" }));
    fireEvent.change(await screen.findByLabelText("Nominal"), { target: { value: "500" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Catat Pembayaran" }).at(-1) as HTMLElement);
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
};

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-03-05T03:00:00.000Z"));
    grants.clear();
    grants.add("purchase:po:local:read");
    grants.add("purchase:po:local:pay");
    submit.mockReset();
    submit.mockImplementation(async () => ({ sent: true, response: order() }));
});
afterEach(() => vi.useRealTimers());

describe("PO detail banner after a confirmed payment (BR29, AC35)", () => {
    test("AC35: a holder of tracking write and read shows the banner with the link to the PO Tracking detail", async () => {
        for (const key of TRACKING) grants.add(key);
        const po = renderPage();
        expect(screen.queryByText(BANNER)).toBeNull();
        await recordPayment();
        const banner = await screen.findByText(BANNER);
        // QA Q3: the banner sits in the card the user is working in, above the summary line.
        const card = screen.getByRole("region", { name: "Termin Pembayaran" });
        expect(within(card).getByText(BANNER)).toBeTruthy();
        const summary = within(card).getByText(/Total Termin/);
        expect(banner.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const link = within(card).getByRole("link", { name: "Buka PO Tracking" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(JSON.parse(link.getAttribute("data-params") ?? "{}")).toEqual({ poSlug: po.slug });
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(screen.queryByText(BANNER)).toBeNull();
    });

    test("AC35: without tracking write the saved payment shows no banner", async () => {
        grants.add(PERMISSIONS.purchase.trackingRead);
        renderPage();
        await recordPayment();
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.queryByText(BANNER)).toBeNull();
    });
});
