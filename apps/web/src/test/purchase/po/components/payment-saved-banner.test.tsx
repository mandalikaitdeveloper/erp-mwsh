// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { render, signInWith } from "../../tracking/render-with-store";
import { buildLedgerPurchaseOrder } from "../fixtures";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: Record<string, string> }) => (
        <a href="#" data-to={to} data-params={JSON.stringify(params)}>{children}</a>
    ),
}));

import { POPaymentTermsCard } from "@/features/purchase/po/components/po-payment-terms-card";
import { PaymentSavedBanner } from "@/features/purchase/po/components/payment/payment-saved-banner";

const READ = "purchase:po:local:read";
const ALL = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite, READ];
const order = (status: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" = "ORDERED") => ({ ...buildLedgerPurchaseOrder({ terms: [{ amount: 1000 }] }), status });
const renderBanner = (permissions: string[], status?: "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED", onClose = vi.fn()) => {
    render(<PaymentSavedBanner po={order(status)} onClose={onClose} />, { store: signInWith(permissions) });
    return onClose;
};

describe("PaymentSavedBanner (BR29, AC35)", () => {
    test("AC35: a holder of the three keys sees the text and a link to the PO Tracking detail of the PO", () => {
        renderBanner(ALL);
        expect(screen.getByText("Pembayaran tercatat. Cek PO Tracking produksi.")).toBeTruthy();
        const link = screen.getByRole("link", { name: "Buka PO Tracking" });
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(JSON.parse(link.getAttribute("data-params") ?? "{}")).toEqual({ poSlug: order().slug });
    });

    test.each([
        ["tracking write", [PERMISSIONS.purchase.trackingRead, READ]],
        ["tracking read", [PERMISSIONS.purchase.trackingWrite, READ]],
        ["PO category read", [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.trackingWrite]],
    ])("AC35: no banner without %s", (_name, permissions) => {
        renderBanner(permissions);
        expect(screen.queryByText(/Pembayaran tercatat/)).toBeNull();
    });

    test("shows for a PARTIALLY_RECEIVED PO", () => {
        renderBanner(ALL, "PARTIALLY_RECEIVED");
        expect(screen.getByText("Pembayaran tercatat. Cek PO Tracking produksi.")).toBeTruthy();
    });

    test("A20: no banner for a RECEIVED PO, because the payment starts no production", () => {
        renderBanner(ALL, "RECEIVED");
        expect(screen.queryByText(/Pembayaran tercatat/)).toBeNull();
    });

    test("QA Q3: the terms card shows the banner inside its region only when the page asks for it", () => {
        const po = order();
        const props = { po, paymentActionsEnabled: true, documentActionsEnabled: true, paymentPermission: PERMISSIONS.purchase.trackingWrite, documentPermission: PERMISSIONS.purchase.trackingWrite, onRecordPayment: vi.fn(), onCancelPayment: vi.fn(), onAddDocument: vi.fn() };
        const store = signInWith(ALL);
        const view = render(<POPaymentTermsCard {...props} />, { store });
        expect(screen.queryByText(/Pembayaran tercatat/)).toBeNull();
        view.rerender(<POPaymentTermsCard {...props} paymentSaved onCloseSavedBanner={vi.fn()} />);
        const region = screen.getByRole("region", { name: "Termin Pembayaran" });
        expect(within(region).getByText("Pembayaran tercatat. Cek PO Tracking produksi.")).toBeTruthy();
    });

    test("Tutup calls onClose", () => {
        const onClose = renderBanner(ALL);
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
