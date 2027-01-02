// @vitest-environment jsdom
// po-eta-lead-time ui.md → Elements (AC1, AC9, AC16, AC20–AC25): one `Estimasi Tiba` per item and the strip that opens per item.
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

const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const AC15: PurchaseOrderArrivalSegmentsDTO = {
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: 23, source: "HISTORY" },
    shipping: { days: 16, source: "HISTORY" },
    total_days: 49,
    estimated_arrival_date: day("2027-02-23"),
};
const EMPTY: PurchaseOrderArrivalSegmentsDTO = {
    approval: { days: 7, source: "ORDER_DEADLINE" },
    payment_wait: { days: 3, source: "TERM_DUE" },
    production: { days: null, source: null },
    shipping: { days: null, source: null },
    total_days: null,
    estimated_arrival_date: null,
};
const PARTIAL: PurchaseOrderArrivalSegmentsDTO = { ...EMPTY, production: { days: 23, source: "HISTORY" } };
// AC14: the ATA of 20 Feb 2027.
const ARRIVED: PurchaseOrderArrivalSegmentsDTO = { ...AC15, shipping: { days: 15, source: "ACTUAL" }, total_days: 46, estimated_arrival_date: day("2027-02-20") };

const NAME = "Sachet Shrink 10";

const buildPo = (segments: PurchaseOrderArrivalSegmentsDTO | null, leadTime: number | null = 45, second = false): ResponsePurchaseOrderDTO => {
    const po = buildPurchaseOrder({
        status: "DRAFT",
        itemLines: [{ slug: "poi-a", qty: 3, price: 1000 }, ...(second ? [{ slug: "poi-b", sku: "SHR-11", name: "Botol 11", qty: 1, price: 1000 }] : [])],
    });
    return {
        ...po,
        slug: "po-a",
        item_count: po.items?.length ?? 0,
        items: (po.items ?? []).map((line) => ({
            ...line, estimated_arrival_date: leadTime === null ? null : day("2027-02-19"), lead_time_days: leadTime, arrival_segments: segments,
        })),
    };
};

const renderWith = (node: ReactNode) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>,
);
const renderDetail = (po: ResponsePurchaseOrderDTO) => {
    service.prodevSources.mockResolvedValue({ items: [] });
    return renderWith(<PoDetailItems po={po} corrected={{ lineSlugs: [], chargeIndexes: [] }} canEdit={false} />);
};
const toggle = (name = NAME) => screen.getByRole("button", { name: `Tahapan estimasi tiba ${name}` });
const strips = (name = NAME) => screen.queryAllByRole("group", { name: `Tahapan estimasi tiba ${name}` });
const allStrips = () => screen.queryAllByRole("group", { name: /^Tahapan estimasi tiba/ });
const segmentText = (strip: HTMLElement, label: string) => within(strip).getByText(label).parentElement!.textContent;
const cell = () => toggle().closest("td")!;
const wide = (): void => { fireEvent.click(screen.getByRole("button", { name: "Lihat Rincian" })); };
const keepSummary = (): void => undefined;

describe.each([["summary", keepSummary], ["Lihat Rincian", wide]] as const)("PO detail arrival estimate (%s)", (_view, open) => {
    const show = (po: ResponsePurchaseOrderDTO) => { renderDetail(po); open(); };

    test("AC1, AC20: an incomplete chain shows the global date and LT global · 45 hari, and the strip is closed", () => {
        show(buildPo(EMPTY));
        expect(cell().textContent).toContain("19 Feb 2027");
        expect(cell().textContent).toContain("LT global · 45 hari");
        expect(toggle().getAttribute("aria-expanded")).toBe("false");
        expect(allStrips()).toHaveLength(0);
    });

    test("AC21: a complete chain shows the detailed date, and the open strip shows the total and the comparison", () => {
        show(buildPo(AC15));
        expect(cell().textContent).toContain("23 Feb 2027");
        expect(cell().textContent).toContain("Rinci · 49 hari");
        expect(cell().textContent).not.toContain("19 Feb 2027");
        fireEvent.click(toggle());
        expect(toggle().getAttribute("aria-expanded")).toBe("true");
        for (const strip of strips()) {
            expect(segmentText(strip, "Approval")).toBe("Approval7 hariBatas Ordered");
            expect(segmentText(strip, "Menunggu Pembayaran")).toBe("Menunggu Pembayaran3 hariJatuh Tempo");
            expect(segmentText(strip, "Produksi")).toBe("Produksi23 hariHistori");
            expect(segmentText(strip, "Pengiriman")).toBe("Pengiriman16 hariHistori");
            expect(within(strip).getByText("Total 49 hari")).toBeTruthy();
            expect(within(strip).getByText("Rinci · 23 Feb 2027")).toBeTruthy();
            expect(within(strip).getByText("Pembanding LT global: 45 hari · 19 Feb 2027")).toBeTruthy();
        }
        // The toggle names every rendered strip.
        const ids = toggle().getAttribute("aria-controls")!.split(" ");
        expect(strips().map((strip) => strip.id).every((id) => ids.includes(id))).toBe(true);
    });

    test("AC9, AC16, AC20: an empty chain shows the notes and the master lead time as the total", () => {
        show(buildPo(EMPTY));
        fireEvent.click(toggle());
        expect(strips().length).toBeGreaterThan(0);
        for (const strip of strips()) {
            expect(segmentText(strip, "Produksi")).toBe("Produksi—Menunggu estimasi produksi dari Purchase");
            expect(segmentText(strip, "Pengiriman")).toBe("Pengiriman—Menunggu estimasi pengiriman dari Purchase");
            expect(within(strip).getByText("Menunggu estimasi produksi dari Purchase").className).toContain("text-muted-foreground");
            expect(within(strip).getByText("Total 45 hari")).toBeTruthy();
            expect(within(strip).getByText("LT global · 19 Feb 2027")).toBeTruthy();
            expect(within(strip).queryByText(/Pembanding/)).toBeNull();
            expect(within(strip).queryByText("Belum lengkap")).toBeNull();
        }
    });

    test("AC22: a partial chain keeps the global estimate", () => {
        show(buildPo(PARTIAL));
        expect(cell().textContent).toContain("19 Feb 2027");
        expect(cell().textContent).toContain("LT global · 45 hari");
    });

    test("AC23: an arrived item shows the ATA with Rinci", () => {
        show(buildPo(ARRIVED));
        expect(cell().textContent).toContain("20 Feb 2027");
        expect(cell().textContent).toContain("Rinci · 46 hari");
    });

    test("AC24: without a master lead time the cell and the total show —, and the toggle stays", () => {
        show(buildPo(EMPTY, null));
        expect(cell().textContent).toContain("—");
        expect(cell().textContent).not.toMatch(/LT global|Rinci/);
        fireEvent.click(toggle());
        for (const strip of strips()) expect(within(strip).getByText("Total —")).toBeTruthy();
    });

    test("AC25: the reader opens and closes the strip of one item only", () => {
        show(buildPo(AC15, 45, true));
        expect(allStrips()).toHaveLength(0);
        fireEvent.click(toggle());
        expect(strips().length).toBeGreaterThan(0);
        expect(strips("Botol 11")).toHaveLength(0);
        fireEvent.click(toggle());
        expect(allStrips()).toHaveLength(0);
    });

    test("F1: aria-controls names only mounted strips", () => {
        show(buildPo(AC15));
        expect(toggle().hasAttribute("aria-controls")).toBe(false);
        fireEvent.click(toggle());
        const ids = toggle().getAttribute("aria-controls")!.split(" ");
        for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
        fireEvent.click(toggle());
        expect(toggle().hasAttribute("aria-controls")).toBe(false);
    });

    test("a line without arrival_segments has no toggle and no strip", () => {
        renderDetail(buildPo(null));
        open();
        expect(screen.queryByRole("button", { name: /^Tahapan estimasi tiba/ })).toBeNull();
        expect(allStrips()).toHaveLength(0);
    });
});

describe("PO detail strip layout", () => {
    test("the summary renders one strip copy for the phone card and one row for md and up", () => {
        renderDetail(buildPo(AC15));
        fireEvent.click(toggle());
        expect(strips()).toHaveLength(2);
    });

    test("Lihat Rincian renders one strip in the row under the item", () => {
        renderDetail(buildPo(AC15));
        wide();
        fireEvent.click(toggle());
        expect(strips()).toHaveLength(1);
        expect(strips()[0]!.closest("tr")!.previousElementSibling!.textContent).toContain("SHR-10");
    });
});

describe("PO list item views keep the global date only", () => {
    test("the items dialog shows no strip, no toggle, and no basis", async () => {
        const po = buildPo(AC15);
        service.detail.mockResolvedValue(po);
        service.prodevSources.mockResolvedValue({ items: [] });
        renderWith(<PurchaseOrderItemsDialog po={po} />);
        fireEvent.click(screen.getByRole("button", { name: /^Lihat 1 item PO/ }));
        await screen.findByRole("table");
        expect(allStrips()).toHaveLength(0);
        expect(screen.queryByText(/LT global|Rinci ·|^Tahapan/)).toBeNull();
    });

    test("the open row of the list shows the date without a strip, a toggle, or a basis", async () => {
        const po = buildPo(AC15);
        service.detail.mockResolvedValue(po);
        service.prodevSources.mockResolvedValue({ items: [] });
        renderWith(<PurchaseOrderItemsRow po={po} />);
        expect(await screen.findByText("19 Feb 2027")).toBeTruthy();
        expect(allStrips()).toHaveLength(0);
        expect(screen.queryByText(/LT global|Rinci ·|^Tahapan/)).toBeNull();
    });
});
