// @vitest-environment jsdom
// po-eta-lead-time ui.md → Elements (AC1, AC9, AC15, AC16): the lead time and the segment strip of the PO detail item table.
import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { PurchaseOrderArrivalSegmentsDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { buildPurchaseOrder } from "../fixtures";

const service = vi.hoisted(() => ({ detail: vi.fn(), prodevSources: vi.fn() }));
vi.mock("@/features/purchase/po/po.service", () => service);

import { PoDetailItems } from "@/features/purchase/po/components/po-detail-items";
import { PurchaseOrderItemsDialog, PurchaseOrderItemsRow } from "@/features/purchase/po/components/po-items-dialog";

const AC15: PurchaseOrderArrivalSegmentsDTO = {
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: 23, source: "HISTORY" },
    shipping: { days: 16, source: "HISTORY" },
    total_days: 49,
    estimated_arrival_date: new Date("2027-02-23T00:00:00.000Z"),
};
const EMPTY: PurchaseOrderArrivalSegmentsDTO = {
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: null, source: null },
    shipping: { days: null, source: null },
    total_days: null,
    estimated_arrival_date: null,
};

const buildPo = (segments: PurchaseOrderArrivalSegmentsDTO | null, leadTime: number | null = 45): ResponsePurchaseOrderDTO => {
    const po = buildPurchaseOrder({ status: "DRAFT", itemLines: [{ slug: "poi-a", qty: 3, price: 1000 }] });
    return {
        ...po,
        slug: "po-a",
        item_count: 1,
        items: (po.items ?? []).map((line) => ({ ...line, estimated_arrival_date: new Date("2027-02-19T00:00:00.000Z"), lead_time_days: leadTime, arrival_segments: segments })),
    };
};

const renderWith = (node: ReactNode) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>,
);
const renderDetail = (po: ResponsePurchaseOrderDTO) => {
    service.prodevSources.mockResolvedValue({ items: [] });
    return renderWith(<PoDetailItems po={po} corrected={{ lineSlugs: [], chargeIndexes: [] }} canEdit={false} />);
};
const strips = () => screen.queryAllByRole("group", { name: "Estimasi tiba rinci Sachet Shrink 10" });
const segmentText = (strip: HTMLElement, label: string) => within(strip).getByText(label).parentElement!.textContent;

describe("PO detail arrival segments", () => {
    test("AC1: the Estimasi Tiba cell of the summary shows the global date and LT 45 hari", () => {
        renderDetail(buildPo(AC15));
        const cell = screen.getByText("LT 45 hari").closest("td")!;
        expect(cell.textContent).toContain("19 Feb 2027");
    });

    test("AC1: the Estimasi Tiba cell of Lihat Rincian shows the global date and LT 45 hari", () => {
        renderDetail(buildPo(AC15));
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        const cell = screen.getByText("LT 45 hari").closest("td")!;
        // The wide table keeps its numeric date format.
        expect(cell.textContent).toContain("19/2/2027");
    });

    test("AC15: the summary strip reads 7, 3, 23, 16 hari, Total 49 hari, and 23 Feb 2027", () => {
        renderDetail(buildPo(AC15));
        // One copy for the phone card and one row for md and up; CSS shows one of them.
        expect(strips()).toHaveLength(2);
        for (const strip of strips()) {
            expect(segmentText(strip, "Approval")).toBe("Approval7 hariBatas Ordered");
            expect(segmentText(strip, "Menunggu Pembayaran")).toBe("Menunggu Pembayaran3 hariJatuh Tempo");
            expect(segmentText(strip, "Produksi")).toBe("Produksi23 hariHistori");
            expect(segmentText(strip, "Pengiriman")).toBe("Pengiriman16 hariHistori");
            expect(within(strip).getByText("Total 49 hari")).toBeTruthy();
            expect(within(strip).getByText("23 Feb 2027")).toBeTruthy();
            expect(within(strip).queryByText("Belum lengkap")).toBeNull();
        }
    });

    test("AC15: Lihat Rincian shows one strip under the item row", () => {
        renderDetail(buildPo(AC15));
        fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" }));
        expect(strips()).toHaveLength(1);
        const row = strips()[0]!.closest("tr")!;
        expect(row.previousElementSibling!.textContent).toContain("SHR-10");
        expect(within(strips()[0]!).getByText("Total 49 hari")).toBeTruthy();
    });

    test("AC9, AC16: empty production and shipping read —, the notes, and Belum lengkap", () => {
        renderDetail(buildPo(EMPTY));
        for (const strip of strips()) {
            expect(segmentText(strip, "Produksi")).toBe("Produksi—Menunggu estimasi produksi dari Purchase");
            expect(segmentText(strip, "Pengiriman")).toBe("Pengiriman—Menunggu estimasi pengiriman dari Purchase");
            expect(within(strip).getByText("Total —")).toBeTruthy();
            expect(within(strip).getByText("Belum lengkap")).toBeTruthy();
        }
        // BR1: the global estimate stays.
        expect(screen.getByText("LT 45 hari").closest("td")!.textContent).toContain("19 Feb 2027");
    });

    test("a line without arrival_segments has no strip, and a line without master lead time has no LT line", () => {
        renderDetail(buildPo(null, null));
        expect(strips()).toHaveLength(0);
        expect(screen.queryByText(/^LT /)).toBeNull();
    });
});

describe("PO list item views keep the global date only", () => {
    test("the items dialog shows no strip and no lead time", async () => {
        const po = buildPo(AC15);
        service.detail.mockResolvedValue(po);
        service.prodevSources.mockResolvedValue({ items: [] });
        renderWith(<PurchaseOrderItemsDialog po={po} />);
        fireEvent.click(screen.getByRole("button", { name: /^Lihat 1 item PO/ }));
        await screen.findByRole("table");
        expect(strips()).toHaveLength(0);
        expect(screen.queryByText(/^LT /)).toBeNull();
    });

    test("the open row of the list shows the date without a strip or lead time", async () => {
        const po = buildPo(AC15);
        service.detail.mockResolvedValue(po);
        service.prodevSources.mockResolvedValue({ items: [] });
        renderWith(<PurchaseOrderItemsRow po={po} />);
        expect(await screen.findByText("19 Feb 2027")).toBeTruthy();
        expect(strips()).toHaveLength(0);
        expect(screen.queryByText(/^LT /)).toBeNull();
    });
});
