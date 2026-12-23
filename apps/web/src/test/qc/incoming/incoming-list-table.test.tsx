/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, params }: { children: ReactNode; to?: string; params?: { slug?: string } }) => (
        <a data-to={to} data-slug={params?.slug}>{children}</a>
    ),
}));

import { ResponseQCIncomingListRowSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingListTable } from "@/features/qc/incoming/components/incoming-list-table";
import { formatSjDate } from "@/features/qc/qc-format";
import { wireIncoming } from "../qc.fixtures";

// ResizeObserver: the table measures its container.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

// N3: list rows come from the shared list row schema, as incomingService.list returns them.
const row = (overrides: Record<string, unknown> = {}) => ResponseQCIncomingListRowSchema.parse({ ...wireIncoming, ...overrides });
const view = (rows: ReturnType<typeof row>[]) => render(<IncomingListTable rows={rows} total={rows.length} page={1} take={25} onPage={vi.fn()} onTake={vi.fn()} />);

describe("IncomingListTable SJ before the receive (AC5)", () => {
    it("AC5: shows - for a missing SJ number and a missing SJ date", () => {
        view([row({ delivery_note_number: null, delivery_note_date: null })]);
        expect(screen.getByText("SJ belum diisi")).toBeTruthy();
    });
});

// The mark of an internal SJ number (final-decision BR67, AC95).
describe("IncomingListTable internal SJ number (AC95)", () => {
    const cellOf = (text: string) => within(screen.getByText(text).parentElement!);
    it("AC95 SJ-2612-IMP-005 shows with Nomor internal; SJ-01 has no mark, also when it equals the internal number; a replaced number has none", () => {
        view([
            row({ slug: "inc-a", incoming_number: "QCI-A", delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-22", delivery_note_number_internal: true }),
            row({ slug: "inc-b", incoming_number: "QCI-B", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-20", delivery_note_number_internal: false, internal_batch_number: "SJ-01" }),
            row({ slug: "inc-c", incoming_number: "QCI-C", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21", delivery_note_number_internal: false }),
        ]);
        expect(cellOf(`SJ SJ-2612-IMP-005 · ${formatSjDate("2026-12-22")}`).getByText("Nomor internal")).toBeTruthy();
        expect(cellOf(`SJ SJ-01 · ${formatSjDate("2026-12-20")}`).queryByText("Nomor internal")).toBeNull();
        expect(cellOf(`SJ SJ/XII/778 · ${formatSjDate("2026-12-21")}`).queryByText("Nomor internal")).toBeNull();
    });
});

describe("IncomingListTable destination (AC12)", () => {
    it("shows the QC warehouse and the destination when the incoming holds one", () => {
        view([row()]);
        expect(screen.getByText(/Gudang QC → Gudang RM/)).toBeTruthy();
    });

    it("reads a null destination of an incoming created by an arrival without failing", () => {
        view([row({ destination_warehouse: null })]);
        expect(screen.getByText(/Gudang QC → Per item/)).toBeTruthy();
    });
});

describe("Dalam QC column header of the list (addendum)", () => {
    it("the hold column header reads Dalam QC, not HOLD", () => {
        view([row()]);
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toContain("Dalam QC");
        expect(headers).not.toContain("HOLD");
    });
});

describe("QA-B: DIRECT wording of the hold column", () => {
    it("QA-B: a DIRECT incoming row with a hold shows Menunggu keputusan QC under the number", () => {
        view([row({ coverage_rule: "DIRECT", summary: { ...wireIncoming.summary, hold_qty: 10 } })]);
        expect(screen.getByText("Menunggu keputusan QC")).toBeTruthy();
    });

    it("QA-B: a COUNT incoming row keeps the plain hold number", () => {
        view([row({ coverage_rule: "COUNT", summary: { ...wireIncoming.summary, hold_qty: 10 } })]);
        expect(screen.queryByText("Menunggu keputusan QC")).toBeNull();
    });
});

const SHIPMENT = { slug: "ship-1", reference: "BL-001", po_slug: "po-1", eta_date: "2026-12-12T00:00:00.000Z", overdue_days: 3 };
const headersOf = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

describe("AC24: Dalam Perjalanan with ETA and delay in the QC list", () => {
    it("AC24: an awaiting incoming from a shipment shows Dalam Perjalanan, the ETA, and Terlambat 3 hari", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: SHIPMENT })]);
        expect(screen.getByText("Dalam Perjalanan")).toBeTruthy();
        expect(screen.queryByText("Menunggu Terima")).toBeNull();
        expect(screen.getByText("12 Des 2026")).toBeTruthy();
        expect(screen.getByText("Terlambat 3 hari")).toBeTruthy();
        expect(headersOf()).toContain("ETA");
    });

    it("shows the ETA without a pill when the shipment is not late", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: { ...SHIPMENT, overdue_days: null } })]);
        expect(screen.getByText("12 Des 2026")).toBeTruthy();
        expect(screen.queryByText(/Terlambat/)).toBeNull();
    });

    it("keeps Menunggu Terima and shows - for an awaiting incoming without a shipment", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: null })]);
        expect(screen.getByText("Menunggu Terima")).toBeTruthy();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
        expect(screen.getByTestId("incoming-eta").textContent).toBe("-");
    });

    it("keeps the normal status label of a received incoming that has a shipment", () => {
        view([row({ status: "QUANTITY_CHECK", shipment: { ...SHIPMENT, overdue_days: null } })]);
        expect(screen.getByText("Cek Kuantitas")).toBeTruthy();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
    });
});

// ─── qc/incoming-item: Item column and all-items popover (BR1–BR4, BR6, AC3–AC9, AC13, N3, N5) ───
const NAMES = ["Botol 30 ml", "Tutup Botol", "Pompa Silver", "Label Botol", "Dus", "Stiker", "Segel", "Karton"];
const previews = (count: number, prefix = "inc-item") =>
    NAMES.slice(0, count).map((name, index) => ({ slug: `${prefix}-${index + 1}`, name }));
const NUMBER = wireIncoming.incoming_number;

const itemCell = (index = 0) => screen.getAllByTestId("incoming-item-names")[index]!;
const cellNames = (index = 0) => within(itemCell(index)).queryAllByRole("listitem").map((item) => item.textContent);
const popoverNames = (number = NUMBER) =>
    within(screen.getByRole("dialog", { name: `Semua item · ${number}` })).getAllByRole("listitem").map((item) => item.textContent);
// Radix DismissableLayer adds its outside pointerdown listener in setTimeout(0) after the popover opens.
const outsideListenerReady = () => act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
});
const openAll = (rest: number, number = NUMBER) => {
    const trigger = screen.getByRole("button", { name: `+${rest} lainnya, semua item ${number}` });
    fireEvent.click(trigger);
    return trigger;
};

describe("qc/incoming-item: Item preview after Supplier (BR1–BR3)", () => {
    afterEach(() => {
        localStorage.clear();
    });

    it("AC3: three items show all three names after Supplier by default, in order, without a click", () => {
        view([row({ item_previews: previews(3) })]);

        const headers = headersOf();
        expect(headers[headers.indexOf("Supplier") + 1]).toBe("Item");
        expect(cellNames()).toEqual(["Botol 30 ml", "Tutup Botol", "Pompa Silver"]);
    });

    it("AC4: an empty item list shows a dash without a trigger", () => {
        view([row({ item_previews: [] })]);

        expect(itemCell().textContent).toBe("—");
        expect(within(itemCell()).queryByRole("button")).toBeNull();
    });

    it("AC4: a row from an older server without item_previews shows a dash without a trigger", () => {
        view([row()]);

        expect(itemCell().textContent).toBe("—");
        expect(within(itemCell()).queryByRole("button")).toBeNull();
    });

    it.each([1, 3])("AC5: %i item(s) show every name and no popover trigger", (count) => {
        view([row({ item_previews: previews(count) })]);

        expect(cellNames()).toEqual(NAMES.slice(0, count));
        expect(within(itemCell()).queryByRole("button")).toBeNull();
    });

    it.each([
        { count: 4, rest: 1 },
        { count: 8, rest: 5 },
    ])("AC6: $count items show the first three names and +$rest lainnya", ({ count, rest }) => {
        view([row({ item_previews: previews(count) })]);

        expect(cellNames()).toEqual(["Botol 30 ml", "Tutup Botol", "Pompa Silver"]);
        const trigger = within(itemCell()).getByRole("button", { name: `+${rest} lainnya, semua item ${NUMBER}` });
        expect(trigger.textContent).toBe(`+${rest} lainnya`);
    });

    it("FT08: equal names of different Incoming items show twice without a key warning", () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        view([row({ item_previews: [{ slug: "inc-item-1", name: "Botol 30 ml" }, { slug: "inc-item-2", name: "Botol 30 ml" }] })]);

        expect(cellNames()).toEqual(["Botol 30 ml", "Botol 30 ml"]);
        expect(consoleError.mock.calls.filter(([message]) => String(message).includes("same key"))).toEqual([]);
        consoleError.mockRestore();
    });

    it("keeps a long unbroken name whole in the cell", () => {
        const long = "BotolKacaParfumSemprotKapasitasTigaPuluhMililiterWarnaBeningTanpaSpasi";
        view([row({ item_previews: [{ slug: "inc-item-1", name: long }] })]);

        expect(cellNames()).toEqual([long]);
    });

    it("keeps a saved custom column order and appends Item after it", () => {
        const saved = ["status", "number", "po_sj", "supplier", "warehouse", "eta", "accepted", "hold", "good", "reject", "issue", "loan", "supplier_open"];
        localStorage.setItem("qc-incoming-list-order", JSON.stringify(saved));
        view([row({ item_previews: previews(1) })]);

        expect(headersOf()).toEqual([
            "Pemeriksaan", "Nomor", "PO / SJ", "Supplier", "Gudang QC → Tujuan", "ETA", "Diterima", "Dalam QC",
            "GOOD", "ISSUE", "Pemakaian", "Pinjaman", "Sisa Supplier", "Item",
        ]);
    });

    it("AC13: the Incoming number still links to its detail", () => {
        view([row({ item_previews: previews(8) })]);

        const link = screen.getByText(NUMBER).closest("a");
        expect(link?.getAttribute("data-to")).toBe("/qc/incoming/$slug");
        expect(link?.getAttribute("data-slug")).toBe("inc-1");
    });
});

describe("qc/incoming-item: empty names (N5)", () => {
    it("N5: an empty name shows a dash in its position in the preview and the popover, with the same count", () => {
        const items = previews(4).map((item, index) => (index === 1 ? { ...item, name: "" } : item));
        view([
            row({ item_previews: items }),
            row({ slug: "inc-2", incoming_number: "QCI-2026-0002", item_previews: previews(2, "inc2-item") }),
        ]);

        expect(cellNames(0)).toEqual(["Botol 30 ml", "—", "Pompa Silver"]);
        expect(cellNames(1)).toEqual(["Botol 30 ml", "Tutup Botol"]);
        openAll(1);
        expect(popoverNames()).toEqual(["Botol 30 ml", "—", "Pompa Silver", "Label Botol"]);
    });
});

describe("qc/incoming-item: all-items popover (BR4)", () => {
    it("AC7: +5 lainnya opens all eight names in order outside the row, which keeps its three names", () => {
        view([row({ item_previews: previews(8) })]);

        openAll(5);

        expect(popoverNames()).toEqual(NAMES);
        const dialog = screen.getByRole("dialog", { name: `Semua item · ${NUMBER}` });
        expect(within(dialog).getByRole("heading", { name: `Semua item · ${NUMBER}` })).toBeTruthy();
        expect(screen.getByRole("table").contains(dialog)).toBe(false);
        expect(cellNames()).toEqual(["Botol 30 ml", "Tutup Botol", "Pompa Silver"]);
    });

    it("AC8: the name list is a named scroll region that the keyboard can reach", () => {
        view([row({ item_previews: previews(8) })]);

        openAll(5);

        const region = within(screen.getByRole("dialog")).getByRole("region", { name: `Daftar item ${NUMBER}` });
        expect(region.tabIndex).toBe(0);
        expect(within(region).getAllByRole("listitem")).toHaveLength(8);
    });

    it("AC9: on a filtered second page, Escape closes the popover and returns focus to its trigger without a page change", async () => {
        const onPage = vi.fn();
        render(<IncomingListTable rows={[row({ item_previews: previews(8) })]} total={30} page={2} take={25} onPage={onPage} onTake={vi.fn()} />);

        const trigger = openAll(5);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        await waitFor(() => expect(document.activeElement).toBe(trigger));
        expect(onPage).not.toHaveBeenCalled();
    });

    it("an outside click closes the popover", async () => {
        view([row({ item_previews: previews(8) })]);

        openAll(5);
        await outsideListenerReady();
        // This Radix build defers the outside dismissal of a primary-button pointerdown to its click.
        fireEvent.pointerDown(document.body);
        fireEvent.click(document.body);

        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    it("another row's trigger shows only that row's names", async () => {
        view([
            row({ item_previews: previews(8) }),
            row({ slug: "inc-2", incoming_number: "QCI-2026-0002", item_previews: previews(4, "inc2-item").map((item) => ({ ...item, name: `${item.name} B` })) }),
        ]);

        openAll(5);
        expect(popoverNames()).toEqual(NAMES);
        await outsideListenerReady();
        const second = screen.getByRole("button", { name: "+1 lainnya, semua item QCI-2026-0002" });
        fireEvent.pointerDown(second);
        fireEvent.click(second);

        await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
        expect(popoverNames("QCI-2026-0002")).toEqual(["Botol 30 ml B", "Tutup Botol B", "Pompa Silver B", "Label Botol B"]);
    });

    it("opening the popover sends no request", () => {
        const fetchSpy = vi.spyOn(globalThis, "fetch");
        view([row({ item_previews: previews(8) })]);

        openAll(5);

        expect(fetchSpy).not.toHaveBeenCalled();
        fetchSpy.mockRestore();
    });
});
