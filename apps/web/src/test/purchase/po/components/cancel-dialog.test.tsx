/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import { useState } from "react";
import { ResponsePurchaseOrderSchema, type ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import type { PurchaseOrderCommand, PurchaseOrderCommandTarget } from "@/features/purchase/po/use.po-command";
import { buildItemLine, fullDraftPoFixture } from "../fixtures";

// Radix measures the checkbox; jsdom has no ResizeObserver.
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;

const cancelMock = vi.fn();
const detailMock = vi.fn();
vi.mock("@/features/purchase/po/po.service", () => ({
    cancelPurchaseOrder: (...args: unknown[]) => cancelMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));

import { CancelDialog } from "@/features/purchase/po/components/actions/cancel-dialog";

type Allocation = { work_order_id: number; allocated_qty: number; cancelled_qty: number; active_qty: number };
type LineSeed = {
    slug?: string; sku?: string; qty: number; open: number; cancelled?: number; unitName?: string; itemUnitName?: string;
    ratio?: { n: string; d: string }; allocations?: Allocation[];
};

const line = ({ slug = "poi-a", sku = "SHR-10", qty, open, cancelled = 0, unitName = "ROLL", itemUnitName = "PCS", ratio = { n: "100", d: "1" }, allocations = [] }: LineSeed) => ({
    ...buildItemLine({ slug, sku, qty, price: 1, unitName, itemUnitName, ratio }),
    open_qty: open,
    cancelled_qty: cancelled,
    allocations: allocations.map((allocation) => ({ month: 12, year: 2026, approved_qty: allocation.allocated_qty, ...allocation })),
});

// A PO detail as the server sends it (L275): the PO-level map `cancel_capacity` only when given (DC1).
const detailOf = (seed: { version?: number; status?: ResponsePurchaseOrderDTO["status"]; items: ReturnType<typeof line>[]; capacity?: ResponsePurchaseOrderDTO["cancel_capacity"] }): ResponsePurchaseOrderDTO =>
    ResponsePurchaseOrderSchema.parse({
        ...fullDraftPoFixture,
        slug: "po-a",
        po_number: "POL20261201001",
        status: seed.status ?? "ORDERED",
        version: seed.version ?? 3,
        items: seed.items,
        ...(seed.capacity === undefined ? {} : { cancel_capacity: seed.capacity }),
    });

// AC8: a line of 2 ROLL, ratio 100, an allocation of 100 PCS (active_line_qty 1), a manual part of 1 ROLL.
const ac8 = () => detailOf({
    items: [line({ qty: 2, open: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 }] })],
    capacity: { "poi-a": { room_qty: 2, allocations: { "41": 1 } } },
});

const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));

let store: ReturnType<typeof createStore>;
let client: QueryClient;
const onOpenChange = vi.fn();

function Harness({ po, readFailure }: { po: ResponsePurchaseOrderDTO; readFailure?: boolean }) {
    const slot = useCommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>();
    const [open, setOpen] = useState(true);
    return open
        ? <CancelDialog open onOpenChange={(next) => { onOpenChange(next); setOpen(next); }} po={po} slot={slot} readFailure={readFailure} />
        : <p>Dialog tertutup</p>;
}

function renderDialog(po: ResponsePurchaseOrderDTO, readFailure?: boolean) {
    client.setQueryDefaults(purchasePoKeys.detail(po.slug), { queryFn: () => detailMock(po.slug) });
    client.setQueryData(purchasePoKeys.detail(po.slug), po);
    return render(<Provider store={store}><QueryClientProvider client={client}><Harness po={po} readFailure={readFailure} /></QueryClientProvider></Provider>);
}

const reason = (text = "Kurangi") => fireEvent.change(screen.getByLabelText("Catatan pembatalan"), { target: { value: text } });
const type = (label: string, value: string, index = 0) => fireEvent.change(screen.getAllByLabelText(label)[index]!, { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Ajukan Pembatalan" }));
// F1-R1-F7: the submit handler is async; wait for it to end inside `act` before a zero-call assertion.
const saveAndSettle = async () => { await act(async () => { save(); await new Promise((resolve) => setTimeout(resolve, 0)); }); };
const valueOf = (label: string, index = 0) => (screen.getAllByLabelText(label)[index] as HTMLInputElement).value;
// BR23: every cancel carries the key of one attempt. The bodies below hold the rest; `sentKeys` holds the keys.
const sentBodies = () => cancelMock.mock.calls.map((call) => { const { idempotency_key: _key, ...rest } = call[1] as { idempotency_key: string; expected_version: number; reason: string; cancellations: Array<{ cancel_unit?: string }> }; return rest; });
const sentKeys = () => cancelMock.mock.calls.map((call) => (call[1] as { idempotency_key: string }).idempotency_key);
const lineRow = (item_slug: string, cancel_qty: number, allocation_cancellations: Array<{ work_order_id: number; cancel_qty: number }>, manual_cancel_qty: number) =>
    ({ item_slug, cancel_qty, allocation_cancellations, manual_cancel_qty, cancel_unit: "LINE" });

beforeEach(() => {
    store = createStore();
    store.set(currentUserAtom, { id: "a", email: "a@test.local", status: "ACTIVE", role: "STAFF", permissions: [], profile: { first_name: "A", last_name: null, photo: null } });
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    cancelMock.mockReset();
    detailMock.mockReset();
    onOpenChange.mockReset();
});

describe("cancel dialog in the line unit (T17)", () => {
    test("AC8 close by the checkbox: the form shows the split, the body is the empty split", async () => {
        cancelMock.mockResolvedValue(ac8());
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        expect(valueOf("Batal alokasi WO 41")).toBe("1");
        expect(valueOf("Manual")).toBe("1");
        expect(valueOf("Jumlah dibatalkan")).toBe("2");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 2, [], 0)] }]));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan");
    });

    test("AC8 close by typing and a partial cancel: each body holds only its own values", async () => {
        cancelMock.mockResolvedValue(ac8());
        const { unmount } = renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "1");
        type("Manual", "1");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 2, [], 0)] }]));
        unmount();
        cancelMock.mockClear();
        renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "1");
        expect(valueOf("Jumlah dibatalkan")).toBe("1");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 1, [{ work_order_id: 41, cancel_qty: 1 }], 0)] }]));
    });

    test.each([
        { name: "case 1", seed: { qty: 3, open: 1, cancelled: 2, unitName: "ROLL", itemUnitName: "KG", ratio: { n: "1", d: "3" }, allocations: [{ work_order_id: 41, allocated_qty: 1, cancelled_qty: 0.67, active_qty: 0.33 }] }, room: 1, label: "sisa 1 ROLL", split: ["1", "0"] },
        { name: "case 2", seed: { qty: 3, open: 2, cancelled: 1, unitName: "unit", itemUnitName: "KG", ratio: { n: "1", d: "300" }, allocations: [{ work_order_id: 41, allocated_qty: 0.01, cancelled_qty: 0, active_qty: 0.01 }] }, room: 2, label: "sisa 2 unit", split: ["2", "0"] },
        { name: "case 3", seed: { qty: 3, open: 0.01, cancelled: 2.99, unitName: "ROLL", itemUnitName: "KG", ratio: { n: "1", d: "3" }, allocations: [{ work_order_id: 41, allocated_qty: 1, cancelled_qty: 1, active_qty: 0 }] }, room: 0, label: "sisa 0 ROLL", split: ["0", "0.01"] },
    ])("AC9 $name: the bucket room comes from active_line_qty and the close sends the empty split", async ({ seed, room, label, split }) => {
        const po = detailOf({ items: [line(seed)], capacity: { "poi-a": { room_qty: seed.open, allocations: { "41": room } } } });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        // Soft: the label and the split are separate expectations (M17-1); a wrong label must not hide the split.
        expect.soft(screen.queryByText(new RegExp(`WO #41 \\(12/2026\\) · ${label}$`))).not.toBeNull();
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        expect([valueOf("Batal alokasi WO 41"), valueOf("Manual")]).toEqual(split);
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", seed.open, [], 0)] }]));
    });

    test.each(["checkbox", "typed"] as const)("AC12 by %s: three closed buckets, the close of 0.02 sends the empty split", async (path) => {
        const zero = (work_order_id: number) => ({ work_order_id, allocated_qty: 0.01, cancelled_qty: 0, active_qty: 0.01 });
        const po = detailOf({
            items: [line({ qty: 0.02, open: 0.02, unitName: "unit", itemUnitName: "KG", ratio: { n: "3", d: "2" }, allocations: [zero(41), zero(42), zero(43)] })],
            capacity: { "poi-a": { room_qty: 0.02, allocations: { "41": 0, "42": 0, "43": 0 } } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        if (path === "checkbox") fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        else type("Manual", "0.02");
        expect(valueOf("Manual")).toBe("0.02");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.02, [], 0)] }]));
    });

    test("AC32: 0.10 + 0.20 is 0.30 in the form and in the body", async () => {
        const po = detailOf({
            items: [line({ qty: 0.4, open: 0.4, unitName: "unit", itemUnitName: "unit", ratio: { n: "1", d: "1" }, allocations: [{ work_order_id: 41, allocated_qty: 0.1, cancelled_qty: 0, active_qty: 0.1 }] })],
            capacity: { "poi-a": { room_qty: 0.4, allocations: { "41": 0.1 } } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        type("Batal alokasi WO 41", "0.1");
        type("Manual", "0.2");
        expect(valueOf("Jumlah dibatalkan")).toBe("0.3");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.3, [{ work_order_id: 41, cancel_qty: 0.1 }], 0.2)] }]));
    });

    test.each(["checkbox", "typed"] as const)("AC32 on a 0.30 line by %s: the close sends the empty split", async (path) => {
        const po = detailOf({
            items: [line({ qty: 0.3, open: 0.3, unitName: "unit", itemUnitName: "unit", ratio: { n: "1", d: "1" }, allocations: [{ work_order_id: 41, allocated_qty: 0.1, cancelled_qty: 0, active_qty: 0.1 }] })],
            capacity: { "poi-a": { room_qty: 0.3, allocations: { "41": 0.1 } } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        if (path === "checkbox") fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        else { type("Batal alokasi WO 41", "0.1"); type("Manual", "0.2"); }
        expect([valueOf("Batal alokasi WO 41"), valueOf("Manual"), valueOf("Jumlah dibatalkan")]).toEqual(["0.1", "0.2", "0.3"]);
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.3, [], 0)] }]));
    });
});

describe("cancel room (T17, BR13, DC6)", () => {
    const ac26 = (room: number) => detailOf({
        items: [line({ qty: 100, open: 100, unitName: "PCS", itemUnitName: "PCS", ratio: { n: "1", d: "1" }, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 }] })],
        capacity: { "poi-a": { room_qty: room, allocations: { "41": 100 } } },
    });
    const roomKnownText = "Tidak bisa batalkan semua sisa: sebagian sisa masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.";

    test.each([[40, "sampai 40 PCS"], [70, "sampai 70 PCS"]])("AC26: room %s keeps the checkbox off with its reason and blocks a total above the room", async (room, offer) => {
        cancelMock.mockResolvedValue(ac26(room));
        renderDialog(ac26(room));
        expect(screen.getByText("Bisa dibatalkan " + room + " PCS")).toBeDefined();
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" })).toHaveProperty("disabled", true);
        expect(screen.getByText(roomKnownText)).toBeDefined();
        expect(screen.getByText(`Anda bisa membatalkan sebagian ${offer}.`)).toBeDefined();
        reason();
        type("Batal alokasi WO 41", String(room + 1));
        expect(screen.getByText(`Qty pembatalan melebihi sisa yang bisa dibatalkan (${room} PCS)`)).toBeDefined();
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
        type("Batal alokasi WO 41", String(room));
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", room, [{ work_order_id: 41, cancel_qty: room }], 0)] }]));
    });

    test("AC33 (2): room 0 shows the reason without a partial offer, and a typed 1 sends nothing", async () => {
        renderDialog(ac26(0));
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" })).toHaveProperty("disabled", true);
        expect(screen.getByText(roomKnownText)).toBeDefined();
        expect(screen.queryByText(/Anda bisa membatalkan sebagian/)).toBeNull();
        reason();
        type("Manual", "1");
        expect(screen.getByText("Qty pembatalan melebihi sisa yang bisa dibatalkan (0 PCS)")).toBeDefined();
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
    });

    test("AC33 (1): without the map the dialog shows no bucket, hides the checkbox, and bounds the total by Open", async () => {
        const po = detailOf({ items: [line({ qty: 10, open: 10, unitName: "PCS", itemUnitName: "PCS", ratio: { n: "1", d: "1" }, allocations: [{ work_order_id: 41, allocated_qty: 10, cancelled_qty: 0, active_qty: 10 }] })] });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        expect(screen.queryByLabelText("Batal alokasi WO 41")).toBeNull();
        expect(screen.getByText("Bisa dibatalkan —")).toBeDefined();
        expect(screen.queryByRole("checkbox", { name: "Batalkan sisa" })).toBeNull();
        expect(screen.getByText("Sisa yang bisa dibatalkan belum tersedia. Muat ulang halaman, atau isi pembatalan sebagian.")).toBeDefined();
        reason();
        type("Manual", "11");
        expect(screen.getByText("Qty pembatalan melebihi Open (10 PCS)")).toBeDefined();
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
        type("Manual", "4");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 4, [], 4)] }]));
    });

    test("AC33 (3): only the filled line and its non-zero entry go out", async () => {
        const two = (work_order_id: number) => ({ work_order_id, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 });
        const po = detailOf({
            items: [line({ slug: "poi-a", qty: 2, open: 2, allocations: [two(41), two(42)] }), line({ slug: "poi-b", sku: "SHR-20", qty: 2, open: 2 })],
            capacity: { "poi-a": { room_qty: 2, allocations: { "41": 1, "42": 1 } }, "poi-b": { room_qty: 2, allocations: {} } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        type("Batal alokasi WO 41", "0.5");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.5, [{ work_order_id: 41, cancel_qty: 0.5 }], 0)] }]));
    });

    // F1-R1-F1 (BR9, DS-O04): a Manual value with three decimals is invalid; it never turns into a close.
    test("a Manual value of 0.125 shows a field message, keeps the close off, and sends nothing", async () => {
        const po = detailOf({
            items: [line({ qty: 0.13, open: 0.13, unitName: "unit", itemUnitName: "unit", ratio: { n: "1", d: "1" } })],
            capacity: { "poi-a": { room_qty: 0.13, allocations: {} } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        type("Manual", "0.125");
        expect(screen.getByText("Maksimal 2 angka desimal")).toBeDefined();
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" }).getAttribute("aria-checked")).toBe("false");
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
        expect(screen.getByText("Maksimal 2 angka desimal")).toBeDefined();
        type("Manual", "0.13");
        expect(screen.queryByText("Maksimal 2 angka desimal")).toBeNull();
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" }).getAttribute("aria-checked")).toBe("true");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.13, [], 0)] }]));
    });

    // F1-R1-F2 (DS-N02, DS-O04): each bucket is checked against its own room; the form needs no browser validation.
    test("a bucket above its WO room shows a field message and sends nothing, with the line room still open", async () => {
        renderDialog(ac8());
        expect(document.querySelector("form")?.noValidate).toBe(true);
        reason();
        type("Batal alokasi WO 41", "1.01");
        expect(screen.getByText("Qty alokasi melebihi sisa WO #41 (1 ROLL)")).toBeDefined();
        // QA1-F3 (BB43): the invalid bucket leaves the close checkbox empty.
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" }).getAttribute("aria-checked")).toBe("false");
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
        type("Batal alokasi WO 41", "1");
        expect(screen.queryByText("Qty alokasi melebihi sisa WO #41 (1 ROLL)")).toBeNull();
    });

    // F1-R2-F1 (BR7, BR9, RA3): the WO room bounds a partial cancel only. A close that fits the line bound sends the empty split.
    test("a close with a bucket above its WO room is still a close and sends the empty split", async () => {
        cancelMock.mockResolvedValue(ac8());
        renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "2");
        expect(screen.queryByText(/Qty alokasi melebihi sisa WO/)).toBeNull();
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" }).getAttribute("aria-checked")).toBe("true");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 2, [], 0)] }]));
    });

    // F1-R2-F3 (BR9, DS-O04): a negative value is never part of a close; its input shows an Indonesian message.
    test("a negative bucket keeps the close off, shows its message at the input, and sends nothing", async () => {
        const two = (work_order_id: number) => ({ work_order_id, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 });
        const po = detailOf({
            items: [line({ qty: 2, open: 2, allocations: [two(41), two(42)] })],
            capacity: { "poi-a": { room_qty: 2, allocations: { "41": 1, "42": 1 } } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        type("Batal alokasi WO 41", "1");
        type("Batal alokasi WO 42", "-0.01");
        type("Manual", "1.01");
        expect(valueOf("Jumlah dibatalkan")).toBe("2");
        expect(screen.getByText("Qty tidak boleh negatif")).toBeDefined();
        expect(screen.getByRole("checkbox", { name: "Batalkan sisa" }).getAttribute("aria-checked")).toBe("false");
        await saveAndSettle();
        expect(cancelMock).not.toHaveBeenCalled();
    });

    // DS-M03 (T56): the finishing action of the cancel request is the destructive variant.
    test("the finishing action uses the destructive variant", () => {
        renderDialog(ac8());
        expect(screen.getByRole("button", { name: "Ajukan Pembatalan" }).className).toContain("bg-destructive");
    });

    // F1-R1-F4 (DS-O01): the label sits above its field in the form wrapper.
    test("every quantity field has its label above it in one column", () => {
        renderDialog(ac8());
        for (const name of ["Manual", "Jumlah dibatalkan"]) {
            const input = screen.getAllByLabelText(name)[0] as HTMLInputElement;
            const label = input.closest("div.space-y-1\\.5")?.querySelector("label");
            expect(label?.textContent).toBe(name);
            expect(label!.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        }
    });

    test("a missing reason and an empty form send nothing", async () => {
        renderDialog(ac8());
        save();
        expect(await screen.findByText("Catatan pembatalan wajib diisi")).toBeDefined();
        reason();
        await waitFor(() => expect(screen.queryByText("Catatan pembatalan wajib diisi")).toBeNull());
        save();
        expect((await screen.findByRole("alert")).textContent).toMatch(/pilih minimal satu baris/i);
        expect(cancelMock).not.toHaveBeenCalled();
    });
});

describe("cancel outcome (T17, BR11, BR16, DS-M07)", () => {
    test("AC36 web half: the BR16 422 shows the reload message in the form root", async () => {
        const message = "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan.";
        cancelMock.mockRejectedValueOnce(new ApiClientError(422, message, { code: "VALIDATION_ERROR", message, details: [{ path: ["root"], message }] }));
        renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "1");
        save();
        expect((await screen.findByRole("alert")).textContent).toBe(message);
        expect(sentBodies()[0]?.cancellations.every((row: { cancel_unit?: string }) => row.cancel_unit === "LINE")).toBe(true);
    });

    // F1-R1-F6 (BR13): a real close (2 of 2) on the second line, with the documented 422 detail; the body index 0 is poi-b.
    test("BR13: the close message of the server shows at the line total of the closed line", async () => {
        const closeMessage = "Sisa item poi-b masih tertahan Incoming yang belum diterima atau barang diterima yang belum dihitung QC. Selesaikan atau batalkan Incoming yang belum diterima, atau tunggu hitung QC.";
        cancelMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", details: [{ path: ["cancellations", 0, "cancel_qty"], message: closeMessage }] }));
        const po = detailOf({
            items: [line({ slug: "poi-a", qty: 2, open: 2 }), line({ slug: "poi-b", sku: "SHR-20", qty: 2, open: 2 })],
            capacity: { "poi-a": { room_qty: 2, allocations: {} }, "poi-b": { room_qty: 2, allocations: {} } },
        });
        renderDialog(po);
        reason();
        type("Manual", "2", 1);
        save();
        const message = await screen.findByText(closeMessage);
        expect(message.closest("[data-cancel-line]")?.getAttribute("data-cancel-line")).toBe("poi-b");
        expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-b", 2, [], 0)] }]);
    });

    test("AC23: a lost answer is read-only; Kirim Ulang 409 refreshes once, and the notice reloads the sent line", async () => {
        const reloaded = detailOf({
            version: 4,
            status: "CANCELLED",
            items: [line({ qty: 2, open: 0, cancelled: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 0, allocations: { "41": 0 } } },
        });
        cancelMock.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockResolvedValue(reloaded);
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        save();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByLabelText("Catatan pembatalan").closest("fieldset")?.disabled).toBe(true);
        expect(screen.queryByRole("button", { name: "Ajukan Pembatalan" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        // F2-R1-F1: the first automatic GET of the 409 is the reload; no click and no second GET.
        const sentLine = () => screen.getByText("SHR-10 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
        await waitFor(() => expect(within(sentLine()).getByText("Dibatalkan 2 ROLL")).toBeDefined());
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
        expect(sentBodies()).toEqual([sentBodies()[0], sentBodies()[0]]);
        // FQ08: "Kirim Ulang" sends the key of the first send.
        expect(sentKeys()[1]).toBe(sentKeys()[0]);
        expect(within(sentLine()).getByText("WO #41 (12/2026) · dibatalkan 100 PCS · sisa 0 ROLL")).toBeDefined();
        expect(within(sentLine()).queryByRole("checkbox")).toBeNull();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("F2-R1-F1: a 409 on the first send reloads at once and keeps the sent line", async () => {
        const reloaded = detailOf({
            version: 4,
            items: [line({ qty: 2, open: 0, cancelled: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 0, allocations: { "41": 0 } } },
        });
        cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockResolvedValue(reloaded);
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        save();
        expect(await screen.findByText("Dibatalkan 2 ROLL")).toBeDefined();
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("F2-R1-F1: when the first GET of a 409 fails, the notice stays and Muat Ulang Data retries", async () => {
        const reloaded = detailOf({
            version: 4,
            items: [line({ qty: 2, open: 0, cancelled: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 0, allocations: { "41": 0 } } },
        });
        cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        detailMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(reloaded);
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        save();
        expect(await screen.findByText("Versi PO ini sudah berubah.")).toBeDefined();
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        expect(screen.queryByText("Dibatalkan 2 ROLL")).toBeNull();
        fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
        expect(await screen.findByText("Dibatalkan 2 ROLL")).toBeDefined();
        expect(detailMock).toHaveBeenCalledTimes(2);
        expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
    });

    // LQ-F1 (live QA): the reload after a 409 resets the inputs; one message tells the user that the PO changed, so the typed quantity is not lost silently.
    describe("LQ-F1: the message after the reload of a 409", () => {
        const RELOADED = "PO sudah berubah. Data terbaru sudah dimuat.";
        const newerPo = () => detailOf({
            version: 4,
            items: [line({ qty: 2, open: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 }] })],
            capacity: { "poi-a": { room_qty: 2, allocations: { "41": 1 } } },
        });
        const conflictAfterTyping = async () => {
            cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
            detailMock.mockResolvedValue(newerPo());
            renderDialog(ac8());
            reason();
            type("Manual", "1");
            expect(valueOf("Manual")).toBe("1");
            save();
            expect(await screen.findByText(RELOADED)).toBeDefined();
        };

        test("R3-F1: the normal case tells the user to enter the quantity again, inside the warning Alert", async () => {
            await conflictAfterTyping();
            const notice = screen.getByText(RELOADED).closest('[data-slot="alert"]');
            expect(notice).not.toBeNull();
            expect(notice!.className).toContain("bg-warning/10");
            expect(within(notice as HTMLElement).getByText(/Isi ulang qty pembatalan, lalu simpan lagi\./)).toBeDefined();
        });

        test("R3-F1: when every line of the reloaded PO has Open 0, the message says no open quantity is left and asks to close the dialog", async () => {
            cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
            detailMock.mockResolvedValue(detailOf({
                version: 4,
                status: "CANCELLED",
                items: [line({ qty: 2, open: 0, cancelled: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
                capacity: { "poi-a": { room_qty: 0, allocations: { "41": 0 } } },
            }));
            renderDialog(ac8());
            reason();
            type("Manual", "1");
            save();
            const notice = (await screen.findByText(RELOADED)).closest('[data-slot="alert"]') as HTMLElement;
            expect(within(notice).getByText("PO ini tidak punya qty open lagi. Tutup dialog ini.")).toBeDefined();
            expect(screen.queryByText(/Isi ulang qty pembatalan/)).toBeNull();
        });

        test("the message stays after the reload, and the inputs show the new defaults", async () => {
            await conflictAfterTyping();
            expect(detailMock).toHaveBeenCalledTimes(1);
            expect(valueOf("Manual")).toBe("0");
            expect(valueOf("Jumlah dibatalkan")).toBe("0");
            expect((screen.getByLabelText("Catatan pembatalan") as HTMLTextAreaElement).value).toBe("");
            // The old "Versi PO ini sudah berubah." notice and its reload button stay hidden: the reload is done.
            expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
            expect(screen.queryByRole("button", { name: "Muat Ulang Data" })).toBeNull();
            expect(onOpenChange).not.toHaveBeenCalledWith(false);
        });

        test("the message goes away when the user edits an input", async () => {
            await conflictAfterTyping();
            type("Manual", "1");
            expect(screen.queryByText(RELOADED)).toBeNull();
        });

        test("the message goes away when the user types a reason", async () => {
            await conflictAfterTyping();
            reason("Baru");
            expect(screen.queryByText(RELOADED)).toBeNull();
        });

        test("the message goes away when the user ticks Batalkan sisa", async () => {
            await conflictAfterTyping();
            fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
            expect(screen.queryByText(RELOADED)).toBeNull();
        });

        test("the message goes away when the user closes the dialog", async () => {
            await conflictAfterTyping();
            fireEvent.click(screen.getByRole("button", { name: "Batal" }));
            expect(onOpenChange).toHaveBeenCalledWith(false);
            expect(screen.queryByText(RELOADED)).toBeNull();
        });

        test("when the first GET fails, the conflict notice shows; the retry that works shows the message instead", async () => {
            cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
            detailMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(newerPo());
            renderDialog(ac8());
            reason();
            type("Manual", "1");
            save();
            expect(await screen.findByText("Versi PO ini sudah berubah.")).toBeDefined();
            expect(screen.queryByText(RELOADED)).toBeNull();
            fireEvent.click(await screen.findByRole("button", { name: "Muat Ulang Data" }));
            expect(await screen.findByText(RELOADED)).toBeDefined();
            expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
        });
    });

    // LQ-F2 (live QA): UNIT→KG 3/2, open 0.02. The API sends the quantity of a `real` column (a 32-bit value), so "Batalkan sisa" must put the exact two-decimal value into the Manual input.
    test("LQ-F2: Batalkan sisa on an open quantity that the API sends as a 32-bit float fills Manual with the exact 0.02", async () => {
        const raw = Math.fround(0.02);
        expect(raw).not.toBe(0.02);
        const po = detailOf({
            items: [line({ qty: 0.02, open: raw, unitName: "UNIT", itemUnitName: "KG", ratio: { n: "3", d: "2" }, allocations: [{ work_order_id: 41, allocated_qty: 0.01, cancelled_qty: 0, active_qty: 0.01 }] })],
            capacity: { "poi-a": { room_qty: raw, allocations: { "41": 0 } } },
        });
        cancelMock.mockResolvedValue(po);
        renderDialog(po);
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        expect(valueOf("Manual")).toBe("0.02");
        expect(valueOf("Jumlah dibatalkan")).toBe("0.02");
        save();
        await waitFor(() => expect(sentBodies()).toEqual([{ expected_version: 3, reason: "Kurangi", cancellations: [lineRow("poi-a", 0.02, [], 0)] }]));
    });

    // F1-R1-F3, F2-R1-F2 (AC23): a partly cancelled line stays open; its saved quantities show, its input stays.
    test("AC23: after a lost partial cancel, Periksa Data shows the saved quantities of the sent line that is still open", async () => {
        const reloaded = detailOf({
            version: 4,
            items: [line({ qty: 2, open: 1, cancelled: 1, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 1, allocations: { "41": 0 } } },
        });
        cancelMock.mockRejectedValueOnce(lost());
        detailMock.mockResolvedValue(reloaded);
        renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "1");
        save();
        const sentLine = () => screen.getByText("SHR-10 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
        await screen.findByText("Status penyimpanan belum pasti");
        expect(within(sentLine()).queryByText(/^Dibatalkan/)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(await within(sentLine()).findByText("Dibatalkan 1 ROLL")).toBeDefined();
        expect(within(sentLine()).getByText("WO #41 (12/2026) · dibatalkan 100 PCS · sisa 0 ROLL")).toBeDefined();
        expect(within(sentLine()).getByText("Open 1 ROLL")).toBeDefined();
        expect(within(sentLine()).getByLabelText("Manual")).toBeDefined();
    });

    // QA1-F1 (AC23): two sent lines with different quantities; each line shows its own saved quantities after the reload.
    test("AC23: Periksa Data shows the saved quantities of each of two sent lines, one of them with Open 0", async () => {
        const before = detailOf({
            items: [
                line({ slug: "poi-a", sku: "SHR-10", qty: 3, open: 3, allocations: [{ work_order_id: 41, allocated_qty: 300, cancelled_qty: 0, active_qty: 300 }] }),
                line({ slug: "poi-b", sku: "SHR-20", qty: 2, open: 2 }),
            ],
            capacity: { "poi-a": { room_qty: 3, allocations: { "41": 3 } }, "poi-b": { room_qty: 2, allocations: {} } },
        });
        const reloaded = detailOf({
            version: 4,
            items: [
                line({ slug: "poi-a", sku: "SHR-10", qty: 3, open: 2, cancelled: 1, allocations: [{ work_order_id: 41, allocated_qty: 300, cancelled_qty: 100, active_qty: 200 }] }),
                line({ slug: "poi-b", sku: "SHR-20", qty: 2, open: 0, cancelled: 2 }),
            ],
            capacity: { "poi-a": { room_qty: 2, allocations: { "41": 2 } }, "poi-b": { room_qty: 0, allocations: {} } },
        });
        cancelMock.mockRejectedValueOnce(lost());
        detailMock.mockResolvedValue(reloaded);
        renderDialog(before);
        reason();
        type("Batal alokasi WO 41", "1");
        type("Manual", "2", 1);
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        expect(sentBodies()).toEqual([{
            expected_version: 3, reason: "Kurangi",
            cancellations: [lineRow("poi-a", 1, [{ work_order_id: 41, cancel_qty: 1 }], 0), lineRow("poi-b", 2, [], 0)],
        }]);
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        const lineA = () => screen.getByText("SHR-10 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
        const lineB = () => screen.getByText("SHR-20 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
        expect(await within(lineA()).findByText("Dibatalkan 1 ROLL")).toBeDefined();
        expect(within(lineA()).getByText("Open 2 ROLL")).toBeDefined();
        expect(within(lineA()).getByText("WO #41 (12/2026) · dibatalkan 100 PCS · sisa 2 ROLL")).toBeDefined();
        expect(await within(lineB()).findByText("Dibatalkan 2 ROLL")).toBeDefined();
        // A line with Open 0 shows the saved summary only: no Open text, no checkbox, no input.
        expect(within(lineB()).queryByText(/^Open /)).toBeNull();
        expect(within(lineB()).queryByRole("checkbox")).toBeNull();
        expect(within(lineB()).queryByLabelText("Manual")).toBeNull();
        expect(within(lineB()).queryByText("Dibatalkan 1 ROLL")).toBeNull();
        expect(within(lineA()).queryByText("Dibatalkan 2 ROLL")).toBeNull();
    });

    // F1-R2-F2 (AC23, BR4, AC7 (2)): every allocation of the sent line shows its result, also a quantity rounded to 0.
    test("AC23: Periksa Data shows an allocation whose cancelled quantity rounded to 0", async () => {
        const seed = { qty: 3, unitName: "unit", itemUnitName: "KG", ratio: { n: "1", d: "300" } };
        const before = detailOf({
            items: [line({ ...seed, open: 3, allocations: [{ work_order_id: 41, allocated_qty: 0.01, cancelled_qty: 0, active_qty: 0.01 }] })],
            capacity: { "poi-a": { room_qty: 3, allocations: { "41": 3 } } },
        });
        const reloaded = detailOf({
            version: 4,
            items: [line({ ...seed, open: 2, cancelled: 1, allocations: [{ work_order_id: 41, allocated_qty: 0.01, cancelled_qty: 0, active_qty: 0.01 }] })],
            capacity: { "poi-a": { room_qty: 2, allocations: { "41": 2 } } },
        });
        cancelMock.mockRejectedValueOnce(lost());
        detailMock.mockResolvedValue(reloaded);
        renderDialog(before);
        reason();
        type("Batal alokasi WO 41", "1");
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        const sentLine = () => screen.getByText("SHR-10 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
        expect(await within(sentLine()).findByText("Dibatalkan 1 unit")).toBeDefined();
        expect(within(sentLine()).getByText("WO #41 (12/2026) · dibatalkan 0 KG · sisa 2 unit")).toBeDefined();
    });

    test("AC23: Periksa Data reloads the PO and keeps the uncertain state", async () => {
        const reloaded = detailOf({
            version: 4,
            items: [line({ qty: 2, open: 0, cancelled: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 0, allocations: { "41": 0 } } },
        });
        cancelMock.mockRejectedValueOnce(lost());
        detailMock.mockResolvedValue(reloaded);
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        save();
        fireEvent.click(await screen.findByRole("button", { name: "Periksa Data" }));
        expect(await screen.findByText("Dibatalkan 2 ROLL")).toBeDefined();
        expect(detailMock).toHaveBeenCalledTimes(1);
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });

    // QA2-F3 (DS-M07, AC23): an amend changed the line unit before "Periksa Data"; the resend list names the unit of the stored payload.
    test("QA2-F3: Periksa Data adopts version 4 with the unit PCS, and the resend list still shows 2 ROLL, the payload that Kirim Ulang sends", async () => {
        const reloaded = detailOf({
            version: 4,
            items: [line({ qty: 2, open: 2, unitName: "PCS", itemUnitName: "PCS", ratio: { n: "1", d: "1" } })],
        });
        cancelMock.mockRejectedValueOnce(lost());
        detailMock.mockResolvedValue(reloaded);
        renderDialog(detailOf({ items: [line({ qty: 2, open: 2 })] }));
        reason();
        type("Manual", "2");
        save();
        await screen.findByText("Status penyimpanan belum pasti");
        expect(screen.getByText("SHR-10 · 2 ROLL")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        // The reload is adopted: the line now shows version 4 in PCS.
        expect(await screen.findByText("Open 2 PCS")).toBeDefined();
        expect(screen.getByText("Akan dikirim ulang")).toBeDefined();
        expect(screen.getByText("SHR-10 · 2 ROLL")).toBeDefined();
        expect(screen.queryByText("SHR-10 · 2 PCS")).toBeNull();
        cancelMock.mockRejectedValueOnce(lost());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(2));
        expect(sentBodies()[1]).toEqual(sentBodies()[0]);
        expect(sentBodies()[1]).toMatchObject({ expected_version: 3, cancellations: [{ item_slug: "poi-a", cancel_qty: 2 }] });
    });

    // X1-R1-F1 (DS-M07, AC23): "Periksa Data" and "Kirim Ulang" never overlap, and the quantity in flight stays on screen.
    describe("Periksa Data and Kirim Ulang", () => {
        const reloadedOne = () => detailOf({
            version: 4,
            items: [line({ qty: 2, open: 1, cancelled: 1, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 1, allocations: { "41": 0 } } },
        });
        const lostPartial = async () => {
            cancelMock.mockRejectedValueOnce(lost());
            renderDialog(ac8());
            reason();
            type("Batal alokasi WO 41", "1");
            save();
            await screen.findByText("Status penyimpanan belum pasti");
        };

        test("while Periksa Data reads, both buttons are locked, a click on Kirim Ulang sends nothing, and the typed quantity stays", async () => {
            let resolveRead!: (po: ResponsePurchaseOrderDTO) => void;
            detailMock.mockReturnValueOnce(new Promise<ResponsePurchaseOrderDTO>((resolve) => { resolveRead = resolve; }));
            await lostPartial();
            fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
            await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
            expect(screen.getByRole("button", { name: "Periksa Data" })).toHaveProperty("disabled", true);
            expect(screen.getByRole("button", { name: "Kirim Ulang" })).toHaveProperty("disabled", true);
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
            expect(cancelMock).toHaveBeenCalledTimes(1);
            expect(detailMock).toHaveBeenCalledTimes(1);
            expect(valueOf("Batal alokasi WO 41")).toBe("1");
            await act(async () => { resolveRead(reloadedOne()); });
            const sentLine = screen.getByText("SHR-10 · Sachet Shrink 10").closest("[data-cancel-line]") as HTMLElement;
            expect(await within(sentLine).findByText("Dibatalkan 1 ROLL")).toBeDefined();
            await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Ulang" })).toHaveProperty("disabled", false));
            expect(screen.getByRole("button", { name: "Periksa Data" })).toHaveProperty("disabled", false);
        });

        test("a failed Periksa Data unlocks both buttons and keeps the typed quantity", async () => {
            detailMock.mockRejectedValueOnce(new Error("offline"));
            await lostPartial();
            fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
            await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
            await waitFor(() => expect(screen.getByRole("button", { name: "Kirim Ulang" })).toHaveProperty("disabled", false));
            expect(screen.getByRole("button", { name: "Periksa Data" })).toHaveProperty("disabled", false);
            expect(valueOf("Batal alokasi WO 41")).toBe("1");
        });

        test("while Kirim Ulang runs, Periksa Data is locked and sends no read", async () => {
            let resolveSend!: (po: ResponsePurchaseOrderDTO) => void;
            cancelMock.mockRejectedValueOnce(lost()).mockReturnValueOnce(new Promise<ResponsePurchaseOrderDTO>((resolve) => { resolveSend = resolve; }));
            renderDialog(ac8());
            reason();
            type("Batal alokasi WO 41", "1");
            save();
            await screen.findByText("Status penyimpanan belum pasti");
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(2));
            expect(screen.getByRole("button", { name: "Periksa Data" })).toHaveProperty("disabled", true);
            fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
            expect(detailMock).not.toHaveBeenCalled();
            expect(valueOf("Batal alokasi WO 41")).toBe("1");
            await act(async () => { resolveSend(reloadedOne()); });
        });
    });

    // R5-F1 (DS-M07, AC23): a retry read and a save never overlap.
    describe("Coba lagi and the save", () => {
        const newest = () => detailOf({
            version: 4,
            items: [line({ qty: 2, open: 1, cancelled: 1, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 100, active_qty: 0 }] })],
            capacity: { "poi-a": { room_qty: 1, allocations: { "41": 0 } } },
        });

        test("while the retry read runs, the save and the inputs are locked and a click on save sends nothing", async () => {
            let resolveRead!: (po: ResponsePurchaseOrderDTO) => void;
            detailMock.mockReturnValueOnce(new Promise<ResponsePurchaseOrderDTO>((resolve) => { resolveRead = resolve; }));
            renderDialog(ac8(), true);
            reason();
            type("Batal alokasi WO 41", "1");
            fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
            await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
            expect(screen.getByRole("button", { name: "Ajukan Pembatalan" })).toHaveProperty("disabled", true);
            expect(screen.getByLabelText("Catatan pembatalan").closest("fieldset")?.disabled).toBe(true);
            // R6-F2: the submit event itself (valid input), not a click on the disabled button, must send nothing.
            await act(async () => {
                fireEvent.submit(document.querySelector("form")!);
                await new Promise((resolve) => setTimeout(resolve, 0));
            });
            expect(cancelMock).not.toHaveBeenCalled();
            await act(async () => { resolveRead(newest()); await Promise.resolve(); });
            expect(await screen.findByText("Open 1 ROLL")).toBeDefined();
            expect(screen.getByRole("button", { name: "Ajukan Pembatalan" })).toHaveProperty("disabled", false);
            expect(cancelMock).not.toHaveBeenCalled();
        });

        // R6-F1: the slot is claimed at once; the saving state renders later. A click in that gap starts no read.
        test("a click on Coba lagi after the PATCH started and before the saving state renders starts no read", async () => {
            let rejectSave!: (error: unknown) => void;
            cancelMock.mockReturnValueOnce(new Promise((_, reject) => { rejectSave = reject; })).mockResolvedValueOnce(ac8());
            renderDialog(ac8(), true);
            reason();
            type("Batal alokasi WO 41", "1");
            const retry = screen.getByRole("button", { name: "Coba lagi" });
            // One act scope: React renders only when it ends, so the button is still on when the PATCH has started.
            await act(async () => {
                save();
                // Bounded (R7-F1): a regression that never starts the PATCH fails the assertion instead of starving the test timer.
                for (let turn = 0; turn < 100 && cancelMock.mock.calls.length === 0; turn += 1) await Promise.resolve();
                expect(cancelMock).toHaveBeenCalledTimes(1);
                expect(retry).toHaveProperty("disabled", false);
                fireEvent.click(retry);
            });
            expect(detailMock).not.toHaveBeenCalled();
            await act(async () => { rejectSave(lost()); await Promise.resolve(); });
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
            expect(valueOf("Jumlah dibatalkan")).toBe("1");
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(2));
            expect(sentBodies()[1]).toEqual(sentBodies()[0]);
        });

        test("while a save runs, Coba lagi is off and starts no read; a lost answer keeps the submitted quantities for Kirim Ulang", async () => {
            let rejectSave!: (error: unknown) => void;
            cancelMock.mockReturnValueOnce(new Promise((_, reject) => { rejectSave = reject; })).mockResolvedValueOnce(ac8());
            renderDialog(ac8(), true);
            reason();
            type("Batal alokasi WO 41", "1");
            save();
            await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(1));
            const retry = screen.getByRole("button", { name: "Coba lagi" });
            expect(retry).toHaveProperty("disabled", true);
            fireEvent.click(retry);
            expect(detailMock).not.toHaveBeenCalled();
            await act(async () => { rejectSave(lost()); await Promise.resolve(); });
            expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
            expect(valueOf("Jumlah dibatalkan")).toBe("1");
            fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
            await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(2));
            expect(sentBodies()[1]).toEqual(sentBodies()[0]);
        });
    });

    test("AC23: closing an uncertain cancel asks first", async () => {
        cancelMock.mockRejectedValueOnce(lost());
        renderDialog(ac8());
        reason();
        type("Batal alokasi WO 41", "1");
        save();
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        expect(await screen.findByText("Tutup tanpa memastikan status?")).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("a reload that ends after the dialog unmounts changes nothing and logs no error", async () => {
        let resolveLatest!: (po: ResponsePurchaseOrderDTO) => void;
        const latest = new Promise<ResponsePurchaseOrderDTO>((resolve) => { resolveLatest = resolve; });
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
        cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Versi PO sudah berubah", { code: "STALE_PURCHASE_ORDER_VERSION" }));
        const ac8Line = () => line({ qty: 2, open: 2, allocations: [{ work_order_id: 41, allocated_qty: 100, cancelled_qty: 0, active_qty: 100 }] });
        // The first GET after the 409 is the reload; it is still running when the dialog unmounts.
        detailMock.mockReturnValueOnce(latest);
        const { unmount } = renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        save();
        await waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));
        unmount();
        resolveLatest(detailOf({ version: 5, items: [ac8Line()] }));
        await latest;
        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});

// T56 (BR23, AC32): the cancel is a request that waits for the Approver PO.
describe("cancel dialog as a request (T56)", () => {
    const REQUEST_LABEL = "Ajukan Pembatalan";
    const requestButton = () => screen.getByRole("button", { name: REQUEST_LABEL });

    test("shows the info line that the cancel waits for the Approver PO", () => {
        renderDialog(ac8());
        const note = screen.getByText("Pembatalan menunggu persetujuan Approver PO. Sampai disetujui, PO berjalan seperti sekarang.");
        expect(note.closest("[role=note]")).not.toBeNull();
    });

    test("the finishing action reads Ajukan Pembatalan, uses the destructive variant, and sends the key", async () => {
        cancelMock.mockResolvedValue(ac8());
        renderDialog(ac8());
        expect(screen.queryByRole("button", { name: "Simpan Pembatalan" })).toBeNull();
        expect(requestButton().className).toContain("bg-destructive");
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        fireEvent.click(requestButton());
        await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(1));
        expect(sentKeys()[0]).toMatch(/\S/);
    });

    test("success toasts that the cancel was requested and closes the dialog", async () => {
        cancelMock.mockResolvedValue({ ...ac8(), revision_outcome: { revision_slug: "rev-1", type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null } });
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        fireEvent.click(requestButton());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan");
    });

    test("a 409 PO_REVISION_PENDING shows the dialog Alert, keeps the dialog, and asks for no reload", async () => {
        cancelMock.mockRejectedValueOnce(new ApiClientError(409, "Revisi menunggu", { code: "PO_REVISION_PENDING" }));
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        fireEvent.click(requestButton());
        const alert = await screen.findByText("Revisi lain masih menunggu persetujuan");
        expect(alert.closest("[role=alert]")).not.toBeNull();
        expect(screen.queryByText("Versi PO ini sudah berubah.")).toBeNull();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        expect(requestButton()).toHaveProperty("disabled", false);
    });

    test("a lost answer shows the DS-M07 notice, and Kirim Ulang sends the same key", async () => {
        cancelMock.mockRejectedValueOnce(lost()).mockResolvedValueOnce(ac8());
        renderDialog(ac8());
        reason();
        fireEvent.click(screen.getByRole("checkbox", { name: "Batalkan sisa" }));
        fireEvent.click(requestButton());
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(2));
        expect(sentKeys()[1]).toBe(sentKeys()[0]);
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pembatalan diajukan untuk persetujuan"));
    });
});
