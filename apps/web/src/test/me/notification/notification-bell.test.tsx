/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    // The permission keys of the token; `has` answers for the key it gets (receive-quantity-difference BR9).
    keys: new Set<string>(["purchase:tracking:read"]),
    count: { data: { unread_count: 0 } as { unread_count: number } | undefined },
    list: {} as Record<string, unknown>,
    markRead: vi.fn(),
    navigate: vi.fn(),
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
}));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (key: string) => state.keys.has(key) }),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => state.navigate }));
vi.mock("@/features/me/notification/use.notification", () => ({
    useNotificationCount: () => state.count,
    useNotificationList: () => state.list,
    useActionNotificationRead: () => ({ mutate: state.markRead }),
}));

import { actAsTokenAtom } from "@/features/auth/auth.store";
import { NotificationBell } from "@/features/me/notification/components/notification-bell";
import type { NotificationCountDifferenceDTO, NotificationReceiveDifferenceDTO, ResponseNotificationDTO } from "@erp/shared/me/notification/notification.schema";

const MESSAGE = "Pembayaran tercatat, cek PO Tracking produksi";
const row = (slug: string, read_at: Date | null): ResponseNotificationDTO => ({
    slug,
    type: "PO_PAYMENT_RECORDED",
    message: MESSAGE,
    po: { slug: `po-${slug}`, po_number: `PO-${slug}` },
    payment: { amount: 600000, currency: "IDR" },
    count_difference: null,
    created_at: new Date("2026-03-04T08:40:00.000Z"),
    read_at,
});
const COUNT_MESSAGE = "Selisih hitung QC";
const countRow = (slug: string, difference: Partial<NotificationCountDifferenceDTO> = {}): ResponseNotificationDTO => ({
    slug,
    type: "QC_COUNT_DIFFERENCE",
    message: COUNT_MESSAGE,
    po: { slug: `po-${slug}`, po_number: `PO-${slug}` },
    payment: null,
    count_difference: {
        transport_method: "Udara",
        shipment_reference: "SHP-1",
        item_name: "KARTU GARANSI",
        unit: "Pcs",
        difference_qty: 60,
        ...difference,
    },
    created_at: new Date("2026-03-04T08:40:00.000Z"),
    read_at: null,
});
const RECEIVE_MESSAGE = "Selisih terima fisik QC";
const receiveItem = (item_name: string, reference_qty: number, received_qty: number, extra: Partial<NotificationReceiveDifferenceDTO["items"][number]> = {}) => ({
    item_name, unit: "kg", reference_qty, received_qty, difference_qty: received_qty - reference_qty, is_absent: false, ...extra,
});
const receiveRow = (slug: string, difference: Partial<NotificationReceiveDifferenceDTO> = {}): ResponseNotificationDTO => ({
    slug,
    type: "QC_RECEIVE_DIFFERENCE",
    message: RECEIVE_MESSAGE,
    po: { slug: `po-${slug}`, po_number: `PO-${slug}` },
    payment: null,
    count_difference: null,
    receive_difference: {
        shipment_slug: "ship-1",
        transport_method: "Darat",
        shipment_reference: "SH-01",
        items: [receiveItem("BOTOL KACA 30 ML", 100, 125)],
        ...difference,
    },
    created_at: new Date("2026-03-04T08:40:00.000Z"),
    read_at: null,
});
const listOf = (items: ResponseNotificationDTO[], extra: Record<string, unknown> = {}) => ({
    data: { pages: [{ items, total: items.length, page: 1, take: 50 }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: state.fetchNextPage,
    refetch: state.refetch,
    ...extra,
});

function renderBell(actAs = false) {
    const store = createStore();
    if (actAs) store.set(actAsTokenAtom, "act-token");
    return render(
        <JotaiProvider store={store}>
            <NotificationBell />
        </JotaiProvider>,
    );
}

beforeEach(() => {
    state.keys = new Set(["purchase:tracking:read"]);
    state.count = { data: { unread_count: 0 } };
    state.list = listOf([]);
});
afterEach(() => vi.clearAllMocks());

describe("NotificationBell button", () => {
    it.each([
        ["only purchase:tracking:write", ["purchase:tracking:write"]],
        ["no key", []],
    ])("BR9, AC21: renders nothing with %s", (_name, keys) => {
        state.keys = new Set(keys);
        const { container } = renderBell();
        expect(container.textContent).toBe("");
        expect(screen.queryByRole("button", { name: /Notifikasi/ })).toBeNull();
    });

    // BB76 (AC26, BR18): the creator of a draft holds the order key of the category and receives "Draft PO disesuaikan".
    it.each(["purchase:po:fragrance:order", "purchase:po:import:order", "purchase:po:local:order"])("BB76, AC26: renders the bell for %s alone", (key) => {
        state.keys = new Set([key]);
        renderBell();
        expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
    });

    // q1-s3-F1 (BR18): the creator of a draft holds the write key of the category (POST /purchase/po, po.route.ts:89).
    it.each(["purchase:po:fragrance:write", "purchase:po:import:write", "purchase:po:local:write"])("BR18: renders the bell for the draft creator key %s alone", (key) => {
        state.keys = new Set([key]);
        renderBell();
        expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
    });

    // The drafts of a Recommendation approve are created by system@system.local (recommendation-approval.write.shared.ts:25), so
    // forecast:rm:approve alone makes no recipient and shows no bell.
    it("BR18: forecast:rm:approve alone shows no bell", () => {
        state.keys = new Set(["forecast:rm:approve"]);
        const { container } = renderBell();
        expect(container.textContent).toBe("");
    });

    it("BR9, AC21: renders the bell for purchase:tracking:read without purchase:tracking:write", () => {
        state.keys = new Set(["purchase:tracking:read"]);
        renderBell();
        expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
    });

    it("has an aria-label and hides the badge at 0", () => {
        renderBell();
        const button = screen.getByRole("button", { name: "Notifikasi" });
        expect(button).toBeTruthy();
        expect(screen.queryByTestId("notification-badge")).toBeNull();
    });

    it("shows the count, and 99+ above 99", () => {
        state.count = { data: { unread_count: 3 } };
        const { unmount } = renderBell();
        expect(screen.getByTestId("notification-badge").textContent).toBe("3");
        unmount();
        state.count = { data: { unread_count: 100 } };
        renderBell();
        expect(screen.getByTestId("notification-badge").textContent).toBe("99+");
    });

    it("keeps the badge hidden while the count has not loaded", () => {
        state.count = { data: undefined };
        renderBell();
        expect(screen.queryByTestId("notification-badge")).toBeNull();
    });
});

describe("NotificationBell popover", () => {
    it("shows the empty state", () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByText("Belum ada notifikasi.")).toBeTruthy();
    });

    it("shows a skeleton while loading", () => {
        state.list = listOf([], { isLoading: true, data: undefined });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByTestId("notification-skeleton")).toBeTruthy();
    });

    it("shows the load error and retries with Coba lagi", () => {
        state.list = listOf([], { isError: true, data: undefined });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getByText("Notifikasi gagal dimuat.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(state.refetch).toHaveBeenCalledTimes(1);
    });

    it("marks unread rows and shows po number, amount and message", () => {
        state.list = listOf([row("a", null), row("b", new Date("2026-03-05T00:00:00.000Z"))]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(screen.getAllByText(MESSAGE)).toHaveLength(2);
        expect(screen.getByText(/PO-a/)).toBeTruthy();
        expect(screen.getAllByText(/Rp\s?600\.000/)).toHaveLength(2);
        const unread = screen.getAllByTestId("notification-unread-dot");
        expect(unread).toHaveLength(1);
        // DS-A05: the unread state is text in the accessible name, not a label on a generic span.
        expect(unread[0]?.getAttribute("aria-hidden")).toBe("true");
        expect(screen.getAllByRole("button", { name: /Belum dibaca/ })).toHaveLength(1);
        expect(screen.getAllByRole("button", { name: new RegExp(MESSAGE) })).toHaveLength(2);
    });

    it("AC38: a click marks read, navigates to the tracking detail, and closes the popover", () => {
        state.list = listOf([row("a", null)]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).toHaveBeenCalledWith("a");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({
            to: "/purchase/tracking/$poSlug",
            params: { poSlug: "po-a" },
        });
        expect(screen.queryByText("Notifikasi gagal dimuat.")).toBeNull();
        expect(screen.queryByText(MESSAGE)).toBeNull();
    });

    it("a click on a read row navigates without a mark read call", () => {
        state.list = listOf([row("b", new Date("2026-03-05T00:00:00.000Z"))]);
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).not.toHaveBeenCalled();
        expect(state.navigate).toHaveBeenCalledTimes(1);
    });

    it("AC45: in act-as a click navigates and sends no mark read request", () => {
        state.list = listOf([row("a", null)]);
        renderBell(true);
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.markRead).not.toHaveBeenCalled();
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ params: { poSlug: "po-a" } });
    });

    it("offers Muat lagi when a next page exists and loads page 2 on click", () => {
        state.list = listOf([row("a", null)], { hasNextPage: true });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByRole("button", { name: "Muat lagi" }));
        expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
    });

    it("loads page 2 when the sentinel intersects", () => {
        const observers: { cb: IntersectionObserverCallback }[] = [];
        vi.stubGlobal(
            "IntersectionObserver",
            class {
                constructor(cb: IntersectionObserverCallback) {
                    observers.push({ cb });
                }
                observe() {}
                disconnect() {}
            },
        );
        state.list = listOf([row("a", null)], { hasNextPage: true });
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        expect(observers.length).toBeGreaterThan(0);
        observers[0]!.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
        expect(state.fetchNextPage).toHaveBeenCalledTimes(1);
        vi.unstubAllGlobals();
    });
});

describe("NotificationBell row of a count difference (lot-inspection BR34)", () => {
    const openBell = () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
    };

    it("AC39: shows the PO, the transport, and the item with its difference, and no amount", () => {
        state.list = listOf([countRow("c")]);
        openBell();
        const button = screen.getByRole("button", { name: new RegExp(COUNT_MESSAGE) });
        expect(button.textContent).toContain("PO-c");
        expect(button.textContent).toContain("Udara");
        expect(button.textContent).toContain("KARTU GARANSI +60 Pcs");
        expect(button.textContent).not.toMatch(/Rp/);
    });

    it("AC39: a shortage has a minus sign and keeps its decimals", () => {
        state.list = listOf([countRow("c", { difference_qty: -30 }), countRow("d", { difference_qty: -1.25, unit: "Kg" })]);
        openBell();
        expect(screen.getByText(/KARTU GARANSI −30 Pcs/)).toBeTruthy();
        expect(screen.getByText(/KARTU GARANSI −1,25 Kg/)).toBeTruthy();
    });

    it("a row without a shipment and without a unit shows no empty part", () => {
        state.list = listOf([countRow("c", { transport_method: null, shipment_reference: null, unit: null })]);
        openBell();
        const button = screen.getByRole("button", { name: new RegExp(COUNT_MESSAGE) });
        expect(button.textContent).toContain("PO-c · KARTU GARANSI +60 · ");
        expect(button.textContent).not.toMatch(/null|undefined/);
    });

    it("AC39: a click marks the row read and opens the PO Delivery detail", () => {
        state.list = listOf([countRow("c")]);
        openBell();
        fireEvent.click(screen.getByText(COUNT_MESSAGE));
        expect(state.markRead).toHaveBeenCalledWith("c");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({
            to: "/purchase/delivery/$poSlug",
            params: { poSlug: "po-c" },
            // A counted shipment has arrived: only the tab "Semua" lists it, so "Kembali ke daftar" finds it again.
            search: { tab: "all" },
        });
    });
});

describe("NotificationBell payment term reminders (purchase-payment BR15, BR21)", () => {
    const REMINDER_MESSAGE = "Pengingat jatuh tempo pembayaran";
    const reminderRow = (slug: string, reminder: Partial<NonNullable<ResponseNotificationDTO["payment_term_reminder"]>> = {}, po_number: string | null = `PO-${slug}`): ResponseNotificationDTO => ({
        slug,
        type: "PO_PAYMENT_TERM_REMINDER",
        message: REMINDER_MESSAGE,
        po: { slug: `po-${slug}`, po_number },
        payment: null,
        count_difference: null,
        payment_term_reminder: {
            term_slug: "term-2",
            term_number: 2,
            due_date: "2027-01-15",
            offset_days: -3,
            remaining_amount: 40_000_000,
            currency: "IDR",
            missing_invoice: false,
            ...reminder,
        },
        created_at: new Date("2027-01-12T01:00:00.000Z"),
        read_at: null,
    });
    const openBell = () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
    };

    it("AC17: the bell shows for purchase:payment:read without purchase:tracking:read", () => {
        state.keys = new Set(["purchase:payment:read", "purchase:po:local:read"]);
        renderBell();
        expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
    });

    it("AC17: the bell stays hidden with only a PO category read", () => {
        state.keys = new Set(["purchase:po:local:read"]);
        const { container } = renderBell();
        expect(container.textContent).toBe("");
    });

    it("AC17: the list shows the reminder with its stage, PO, term, due date, and remaining amount", () => {
        state.keys = new Set(["purchase:payment:read", "purchase:po:local:read"]);
        state.list = listOf([reminderRow("r")]);
        openBell();
        const button = screen.getByRole("button", { name: new RegExp(REMINDER_MESSAGE) });
        expect(button.textContent).toContain("H-3 · PO-r · Termin 2 · 15/01/2027 · Rp40.000.000");
    });

    it.each([
        [-7, "H-7"],
        [-3, "H-3"],
        [-1, "H-1"],
        [0, "Jatuh tempo hari ini"],
        [1, "Lewat jatuh tempo 1 hari"],
        [15, "Lewat jatuh tempo 15 hari"],
    ])("the offset %s reads '%s'", (offset_days, label) => {
        state.list = listOf([reminderRow("r", { offset_days })]);
        openBell();
        expect(screen.getByRole("button", { name: new RegExp(REMINDER_MESSAGE) }).textContent).toContain(`${label} · PO-r`);
    });

    it("AC29, BR21: a reminder whose term had no invoice shows 'Invoice Belum Ada'", () => {
        state.list = listOf([reminderRow("r", { missing_invoice: true })]);
        openBell();
        expect(screen.getByText("Invoice Belum Ada")).toBeTruthy();
    });

    it("a reminder whose term had an invoice shows no flag", () => {
        state.list = listOf([reminderRow("r", { missing_invoice: false })]);
        openBell();
        expect(screen.queryByText("Invoice Belum Ada")).toBeNull();
    });

    it("a foreign currency reminder shows its own currency", () => {
        state.list = listOf([reminderRow("r", { currency: "USD", remaining_amount: 1000 })]);
        openBell();
        expect(screen.getByRole("button", { name: new RegExp(REMINDER_MESSAGE) }).textContent).toContain("$1.000,00");
    });

    it("AC17: a click marks the row read and opens the payment page with the PO number as search", () => {
        state.list = listOf([reminderRow("r")]);
        openBell();
        fireEvent.click(screen.getByText(REMINDER_MESSAGE));
        expect(state.markRead).toHaveBeenCalledWith("r");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toEqual({ to: "/purchase/payment", search: { tab: "terms", set: "open", search: "PO-r" } });
    });

    it("a click on a reminder of a PO without a number opens the payment page without a search text", () => {
        state.list = listOf([reminderRow("r", {}, null)]);
        openBell();
        fireEvent.click(screen.getByText(REMINDER_MESSAGE));
        expect(state.navigate.mock.calls[0]?.[0]).toEqual({ to: "/purchase/payment", search: { tab: "terms", set: "open" } });
    });

    it("the other types keep their targets", () => {
        state.list = listOf([row("p", null)]);
        openBell();
        fireEvent.click(screen.getByText(MESSAGE));
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/purchase/tracking/$poSlug", params: { poSlug: "po-p" } });
    });
});

describe("NotificationBell row of a receive difference (receive-quantity-difference BR4, BR8)", () => {
    const openBell = () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
    };
    // FT08: the item lines are one text block, one line per item, so no element needs a key of its own.
    const lines = () => {
        const blocks = screen.getByRole("button", { name: new RegExp(RECEIVE_MESSAGE) }).querySelectorAll("[data-receive-items]");
        expect(blocks).toHaveLength(1);
        return blocks[0]!.textContent!.split("\n");
    };

    it("AC6: shows the PO, the transport, the shipment, and the item with its reference and received quantity", () => {
        state.list = listOf([receiveRow("r")]);
        openBell();
        const button = screen.getByRole("button", { name: new RegExp(RECEIVE_MESSAGE) });
        expect(button.textContent).toContain("PO-r · Darat · SH-01 · ");
        expect(lines()).toEqual(["BOTOL KACA 30 ML 100 → 125 kg"]);
        expect(button.textContent).not.toMatch(/Rp|null|undefined/);
    });

    it("AC7, AC15: a shortage line, and an absent item names the full shipment", () => {
        state.list = listOf([receiveRow("r", { items: [receiveItem("BOTOL KACA 30 ML", 100, 80), receiveItem("TUTUP 24 MM", 100, 0, { unit: "Pcs", is_absent: true })] })]);
        openBell();
        expect(lines()).toEqual(["BOTOL KACA 30 ML 100 → 80 kg", "TUTUP 24 MM tidak datang (dikirim 100 Pcs)"]);
    });

    it("AC25, AC26: without a shipment there is no transport part, every item has its line, and the absent one names the allocation", () => {
        state.list = listOf([receiveRow("r", {
            shipment_slug: null, transport_method: null, shipment_reference: null,
            items: [
                receiveItem("BOTOL KACA 30 ML", 100, 125), receiveItem("TUTUP 24 MM", 100, 0, { unit: "Pcs", is_absent: true }),
                receiveItem("LABEL 2", 1000, 900, { unit: "Pcs" }), receiveItem("STIKER", 500, 450, { unit: "Pcs" }),
            ],
        })]);
        openBell();
        const button = screen.getByRole("button", { name: new RegExp(RECEIVE_MESSAGE) });
        expect(button.textContent).toContain("PO-r · ");
        expect(button.textContent).not.toContain("Darat");
        expect(lines()).toEqual([
            "BOTOL KACA 30 ML 100 → 125 kg", "TUTUP 24 MM tidak datang (dialokasikan 100 Pcs)", "LABEL 2 1.000 → 900 Pcs", "STIKER 500 → 450 Pcs",
        ]);
    });

    it("an item without a unit shows its quantities without a unit", () => {
        state.list = listOf([receiveRow("r", { items: [receiveItem("BOTOL", 100, 125, { unit: null }), receiveItem("TUTUP", 10, 0, { unit: null, is_absent: true })] })]);
        openBell();
        expect(lines()).toEqual(["BOTOL 100 → 125", "TUTUP tidak datang (dikirim 10)"]);
    });

    it("AC14: a click marks the row read and opens the PO Delivery detail", () => {
        state.list = listOf([receiveRow("r")]);
        openBell();
        fireEvent.click(screen.getByText(RECEIVE_MESSAGE));
        expect(state.markRead).toHaveBeenCalledWith("r");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/purchase/delivery/$poSlug", params: { poSlug: "po-r" }, search: { tab: "all" } });
    });
});

describe("NotificationBell rows of a Recommendation revision (transaction-control ui.md → Bell popover, AC17, AC26)", () => {
    const unit = { scope: "RM_GROUP" as const, planning_group: "FP_LOCAL" as const, prodev_projection_slug: null, month: 1, year: 2027, label: "RM Lokal Jan 2027" };
    const unitRow = (type: "RECOMMENDATION_WO_RETURNED" | "DRAFT_PO_ADJUSTED", message: string): ResponseNotificationDTO => ({
        slug: type,
        type,
        message,
        po: { slug: "dpo-1", po_number: "DPO-260110" },
        payment: null,
        count_difference: null,
        recommendation_unit: unit,
        created_at: new Date("2026-03-04T08:40:00.000Z"),
        read_at: null,
    });
    const openBell = () => {
        renderBell();
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
    };

    it("AC17: the WO return shows its message, the draft, and the unit label", () => {
        state.list = listOf([unitRow("RECOMMENDATION_WO_RETURNED", "WO dikembalikan Purchase")]);
        openBell();
        const button = screen.getByRole("button", { name: /WO dikembalikan Purchase/ });
        expect(button.textContent).toContain("DPO-260110 · RM Lokal Jan 2027");
    });

    it("AC26: the draft adjustment shows its message, the draft, and the unit label", () => {
        state.list = listOf([unitRow("DRAFT_PO_ADJUSTED", "Draft PO disesuaikan oleh revisi Rekomendasi")]);
        openBell();
        const button = screen.getByRole("button", { name: /Draft PO disesuaikan oleh revisi Rekomendasi/ });
        expect(button.textContent).toContain("DPO-260110 · RM Lokal Jan 2027");
    });

    // BB66: a draft without a number leaves no "-" placeholder before the unit label.
    it.each(["RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED"] as const)("BB66: %s of a draft without a number renders only the present parts", (type) => {
        state.list = listOf([{ ...unitRow(type, "Pesan"), po: { slug: "dpo-1", po_number: null } }]);
        openBell();
        const detail = screen.getByRole("button", { name: /Pesan/ }).textContent ?? "";
        expect(detail).toContain("RM Lokal Jan 2027 · ");
        expect(detail).not.toContain("- ·");
        expect(detail).not.toContain("-  ·");
    });

    const returnedRow = (recommendationUnit: ResponseNotificationDTO["recommendation_unit"], po: ResponseNotificationDTO["po"] = { slug: "dpo-1", po_number: "DPO-260110" }): ResponseNotificationDTO => ({
        ...unitRow("RECOMMENDATION_WO_RETURNED", "WO dikembalikan Purchase"),
        po,
        recommendation_unit: recommendationUnit,
    });
    const clickReturned = (item: ResponseNotificationDTO) => {
        state.list = listOf([item]);
        openBell();
        fireEvent.click(screen.getByRole("button", { name: /WO dikembalikan Purchase/ }));
    };

    it("AC17: a WO return of an RM group marks the row read and opens /forecast/rm with the group", () => {
        clickReturned(returnedRow(unit));
        expect(state.markRead).toHaveBeenCalledWith("RECOMMENDATION_WO_RETURNED");
        expect(state.navigate).toHaveBeenCalledTimes(1);
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/forecast/rm", search: { group: "FP_LOCAL", start_month: 1, start_year: 2027 } });
    });

    it("AC17: a WO return of a Prodev unit opens the Rekomendasi tab of the projection", () => {
        clickReturned(returnedRow({ ...unit, scope: "PRODEV", planning_group: null, prodev_projection_slug: "proj-1", label: "Prodev A Jan 2027" }));
        expect(state.markRead).toHaveBeenCalledWith("RECOMMENDATION_WO_RETURNED");
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/prodev/$id", params: { id: "proj-1" }, search: { tab: "rekomendasi", month: 1, year: 2027 } });
    });

    it("AC17: a WO return of the Discontinue unit opens the Discontinue material tab", () => {
        clickReturned(returnedRow({ ...unit, scope: "DISCONTINUE", planning_group: null, label: "Discontinue Jan 2027" }));
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/forecast/discontinue", search: { tab: "material", month: 1, year: 2027 } });
    });

    it("AC17: a WO return without a PO number still renders its row and the unit label", () => {
        state.list = listOf([returnedRow(unit, { slug: "dpo-1", po_number: null })]);
        openBell();
        const button = screen.getByRole("button", { name: /WO dikembalikan Purchase/ });
        expect(button.textContent).toContain("RM Lokal Jan 2027");
    });

    it("AC26: a draft adjustment marks the row read and opens the PO detail", () => {
        state.list = listOf([unitRow("DRAFT_PO_ADJUSTED", "Draft PO disesuaikan oleh revisi Rekomendasi")]);
        openBell();
        fireEvent.click(screen.getByRole("button", { name: /Draft PO disesuaikan oleh revisi Rekomendasi/ }));
        expect(state.markRead).toHaveBeenCalledWith("DRAFT_PO_ADJUSTED");
        expect(state.navigate.mock.calls[0]?.[0]).toMatchObject({ to: "/purchase/po/$slug", params: { slug: "dpo-1" } });
    });

    it("AC26: a draft adjustment with po_number null still renders", () => {
        state.list = listOf([{ ...unitRow("DRAFT_PO_ADJUSTED", "Draft PO disesuaikan oleh revisi Rekomendasi"), po: { slug: "dpo-1", po_number: null } }]);
        openBell();
        expect(screen.getByRole("button", { name: /Draft PO disesuaikan oleh revisi Rekomendasi/ }).textContent).toContain("RM Lokal Jan 2027");
    });

    it("AC17: a holder of forecast:rm:submit sees the bell", () => {
        state.keys = new Set(["forecast:rm:submit"]);
        renderBell();
        expect(screen.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
    });

    it("a WO return under act-as does not mark the row read", () => {
        state.list = listOf([returnedRow(unit)]);
        renderBell(true);
        fireEvent.click(screen.getByRole("button", { name: "Notifikasi" }));
        fireEvent.click(screen.getByRole("button", { name: /WO dikembalikan Purchase/ }));
        expect(state.markRead).not.toHaveBeenCalled();
        expect(state.navigate).toHaveBeenCalledTimes(1);
    });

    it("a row of another type shows no unit label", () => {
        state.list = listOf([row("a", null)]);
        openBell();
        expect(screen.getByRole("button", { name: new RegExp(MESSAGE) }).textContent).not.toContain("RM Lokal");
    });
});
