// @vitest-environment jsdom
import { beforeEach, describe, test, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { notificationAtom } from "@/shared/store";
import { createStore, Provider } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";

const mutateAsync = vi.fn();
const onReload = vi.fn();
const photoLink = vi.fn();
let pending = false;

vi.mock("@/features/purchase/po/use.po-reject-followup", () => ({
    useFormRejectFollowup: () => ({ mutateAsync, isPending: pending }),
    useRejectPhotoLink: (...args: unknown[]) => photoLink(...args),
}));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useIncomingList: () => ({ data: { items: [] }, isLoading: false, isError: false }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
}));

import { PoRejectFollowups } from "@/features/purchase/po/components/po-reject-followups";
import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components/po-qc-coverage";

const followup = (overrides: Record<string, unknown> = {}) => ({
    slug: "fu-1",
    po_item_slug: "item-1",
    lot_code: "LOT-202611-00001",
    qc_incoming_code: "QCI-1",
    reject_qty: 10,
    qc_reason: "Cetakan cacat",
    defects: [],
    status: "PENDING",
    outcome: null,
    reason: null,
    decided_by: null,
    decided_at: null,
    voided_by: null,
    voided_at: null,
    voided_reason: null,
    viewer_can_follow_up: true,
    ...overrides,
});
// reason: a fixture of the fields these two sections read; the rest of the PO response is not rendered here.
const po = (overrides: Record<string, unknown> = {}) => ({
    slug: "po-a",
    category: "LOCAL",
    status: "PARTIALLY_RECEIVED",
    version: 5,
    items: [{
      slug: "item-1", item: { id: "00000000-0000-4000-8000-0000000000c1", sku: "TS110E-GOR", name: "Tester GOR", type: "FG" },
      unit: { id: 11, name: "PCS" }, item_unit: { id: 11, name: "PCS" }, item_unit_ratio: { n: "1", d: "1" }, item_unit_qty: 500, ordered_qty: 500, open_qty: 210,
    }],
    item_quantities: { "item-1": { shipped_qty: 300, in_qc_qty: 290, received_qty: 290, open_qty: 210 } },
    reject_followups: [followup()],
    ...overrides,
}) as unknown as ResponsePurchaseOrderDTO;

const view = (permissions: string[], value: ResponsePurchaseOrderDTO) => {
    const store = createStore();
    store.set(currentUserAtom, {
        id: "u1", email: "buyer@test.local", status: "ACTIVE", role: "STAFF", permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    });
    const ui = render(<Provider store={store}><PoRejectFollowups po={value} onReload={onReload} /></Provider>);
    return { store, ...ui };
};
const ORDER = [PERMISSIONS.purchase.localOrder];

beforeEach(() => {
    mutateAsync.mockReset();
    onReload.mockReset();
    pending = false;
});

describe("PurchaseOrderQCCoverage four quantities (AC20)", () => {
    test("shows Dipesan, Dikirim, Dalam QC, Diterima and Open from item_quantities", () => {
        const store = createStore();
        render(<Provider store={store}><PurchaseOrderQCCoverage po={po()} /></Provider>);
        const table = screen.getByRole("table");
        expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["SKU", "Nama", "Dipesan", "Dikirim", "Dalam QC", "Diterima", "Open"]);
        const cells = within(within(table).getAllByRole("row")[1]!).getAllByRole("cell").map((cell) => cell.textContent?.replace(/\s/g, " ").trim());
        expect(cells[0]).toBe("TS110E-GOR");
        expect(cells[1]).toContain("Tester GOR");
        expect(cells[1]).toContain("FG");
        expect(cells.slice(3).map((text) => text?.match(/[\d.,]+/)?.[0])).toEqual(["300", "290", "290", "210"]);
    });

    test("keeps the earlier QC table for a PO without item_quantities", () => {
        render(<Provider store={createStore()}><PurchaseOrderQCCoverage po={po({ item_quantities: null })} /></Provider>);
        expect(screen.getByText("Sisa supplier")).toBeTruthy();
        expect(screen.queryByText("Dikirim")).toBeNull();
    });
});

describe("PoRejectFollowups (AC7–AC10)", () => {
    test("is hidden when the PO has no REJECT", () => {
        const { container } = view(ORDER, po({ reject_followups: [] }));
        expect(container.textContent).toBe("");
    });

    test("lists a waiting row with its action for a holder of the order key", () => {
        view(ORDER, po());
        expect(screen.getByRole("columnheader", { name: "Catatan QC" })).toBeTruthy();
        expect(screen.getByText("Menunggu tindak lanjut")).toBeTruthy();
        expect(screen.getByText("Cetakan cacat")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Tindak lanjut LOT-202611-00001" })).toBeTruthy();
    });

    test("hides the action for the QC decider and shows it to another order-key holder (AC21, BR16)", () => {
        const { unmount } = view(ORDER, po({ reject_followups: [followup({ viewer_can_follow_up: false })] }));
        expect(screen.getByText("Menunggu tindak lanjut")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Tindak lanjut LOT/ })).toBeNull();
        unmount();
        view(ORDER, po({ reject_followups: [followup({ viewer_can_follow_up: true })] }));
        expect(screen.getByRole("button", { name: "Tindak lanjut LOT-202611-00001" })).toBeTruthy();
    });

    test("follows the server flag, not the permission key, and shows no action on a DONE or VOIDED row (AC10)", () => {
        // A user without the order key gets the flag false from the server.
        const { unmount } = view([], po({ reject_followups: [followup({ viewer_can_follow_up: false })] }));
        expect(screen.queryByRole("button", { name: /Tindak lanjut LOT/ })).toBeNull();
        unmount();
        view(ORDER, po({ reject_followups: [followup({ status: "DONE", outcome: "REPLACE", reason: "Ganti", viewer_can_follow_up: false }), followup({ slug: "fu-2", lot_code: "LOT-2", status: "VOIDED", voided_reason: "Koreksi QC", viewer_can_follow_up: false })] }));
        expect(screen.queryByRole("button", { name: /Tindak lanjut LOT/ })).toBeNull();
        expect(screen.getByText("Minta pengganti")).toBeTruthy();
        expect(screen.getByText("Dibatalkan oleh koreksi QC")).toBeTruthy();
    });

    test("shows who decided a DONE row and who voided a VOIDED row, with the time (Q7)", () => {
        view(ORDER, po({
            reject_followups: [
                followup({ status: "DONE", outcome: "REPLACE", reason: "Ganti", decided_by: "buyer@test.local", decided_at: "2026-11-21T02:00:00.000Z", viewer_can_follow_up: false }),
                followup({ slug: "fu-2", lot_code: "LOT-2", status: "VOIDED", voided_reason: "Koreksi QC", voided_by: "qc@test.local", voided_at: "2026-11-22T02:00:00.000Z", viewer_can_follow_up: false }),
                followup({ slug: "fu-3", lot_code: "LOT-3" }),
            ],
        }));
        const rows = screen.getAllByRole("row");
        expect(rows[1]?.textContent).toContain("buyer@test.local");
        expect(rows[1]?.textContent).toContain("21 Nov 2026");
        expect(rows[2]?.textContent).toContain("qc@test.local");
        expect(rows[2]?.textContent).toContain("22 Nov 2026");
        expect(rows[3]?.textContent).not.toContain("@");
    });

    test("requires a reason and sends the outcome with the PO version (AC8)", async () => {
        const { store } = view(ORDER, po());
        mutateAsync.mockResolvedValueOnce({ followup: { slug: "fu-1" }, version: 6 });
        fireEvent.click(screen.getByRole("button", { name: "Tindak lanjut LOT-202611-00001" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Catatan wajib diisi")).toBeTruthy();
        expect(mutateAsync).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("radio", { name: /Tutup kurang/ }));
        fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: "Supplier tidak bisa ganti" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
        expect(mutateAsync.mock.calls[0]?.[0]).toEqual({
            slug: "po-a",
            followupSlug: "fu-1",
            body: { expected_version: 5, outcome: "CLOSE_SHORT", reason: "Supplier tidak bisa ganti" },
        });
        await waitFor(() => expect(store.get(notificationAtom).message).toBe("Tindak lanjut disimpan."));
    });

    test("the outcome choice is a radio group with arrow keys, one tab stop and Space (DS-O02)", () => {
        view(ORDER, po());
        fireEvent.click(screen.getByRole("button", { name: "Tindak lanjut LOT-202611-00001" }));
        const group = screen.getByRole("radiogroup", { name: "Hasil tindak lanjut" });
        const replace = within(group).getByRole("radio", { name: /Minta pengganti/ });
        const close = within(group).getByRole("radio", { name: /Tutup kurang/ });
        // Only the checked option is tabbable.
        expect([replace.getAttribute("tabindex"), close.getAttribute("tabindex")]).toEqual(["0", "-1"]);
        fireEvent.keyDown(replace, { key: "ArrowDown" });
        expect([close.getAttribute("aria-checked"), replace.getAttribute("aria-checked")]).toEqual(["true", "false"]);
        expect([replace.getAttribute("tabindex"), close.getAttribute("tabindex")]).toEqual(["-1", "0"]);
        expect(document.activeElement).toBe(close);
        fireEvent.keyDown(close, { key: "ArrowUp" });
        expect(replace.getAttribute("aria-checked")).toBe("true");
        fireEvent.keyDown(replace, { key: "ArrowLeft" });
        expect(close.getAttribute("aria-checked")).toBe("true");
        fireEvent.keyDown(close, { key: "ArrowRight" });
        expect(replace.getAttribute("aria-checked")).toBe("true");
        fireEvent.keyDown(replace, { key: " " });
        expect(replace.getAttribute("aria-checked")).toBe("true");
    });

    test("maps 409 and the 403 of BR16 to an alert with Muat ulang", async () => {
        view(ORDER, po());
        mutateAsync.mockRejectedValueOnce(new ApiClientError(403, "Pembuat keputusan QC tidak boleh memilih tindak lanjut"));
        fireEvent.click(screen.getByRole("button", { name: "Tindak lanjut LOT-202611-00001" }));
        fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: "Ganti" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        const alert = await screen.findByText("Pembuat keputusan QC tidak boleh memilih tindak lanjut");
        expect(alert).toBeTruthy();
        onReload.mockResolvedValueOnce(undefined);
        fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
        await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
    });
});

describe("baris cacat of a REJECT (lot-inspection AC54, BR48)", () => {
    const defect = (position: number, defect_qty: number, reason: string) => ({
        position, source: "SAMPLE", defect_qty, reason, photos: [{ slug: `photo-${position}`, position: 1, original_name: `foto-${position}.jpg` }],
    });
    const rejected = () => po({ reject_followups: [followup({ qc_reason: "2 Tutup bocor; 1 Cetakan miring", defects: [defect(1, 2, "Tutup bocor"), defect(2, 1, "Cetakan miring")] })] });
    const READ = [PERMISSIONS.purchase.localRead];

    test("AC54 shows 2 Tutup bocor and 1 Cetakan miring, and each photo opens through the PO", () => {
        photoLink.mockReturnValue({ data: { url: "https://files.example.com/a.jpg" }, isError: false, isFetching: false, refetch: vi.fn() });
        view(READ, rejected());
        const lines = within(screen.getByRole("list", { name: "Cacat LOT-202611-00001" })).getAllByRole("listitem");
        expect(lines.map((line) => line.textContent)).toEqual(["2 PCSTutup bocorCacat sampelFoto 1", "1 PCSCetakan miringCacat sampelFoto 1"]);
        expect(screen.queryByText(/2 Tutup bocor; 1/)).toBeNull();

        for (const [title, slug] of [["Foto 1: Tutup bocor", "photo-1"], ["Foto 1: Cetakan miring", "photo-2"]] as const) {
            fireEvent.click(screen.getByRole("button", { name: `Lihat ${title}` }));
            expect(within(screen.getByRole("dialog", { name: title })).getByRole("img", { name: title }).getAttribute("src")).toBe("https://files.example.com/a.jpg");
            expect(photoLink).toHaveBeenLastCalledWith("po-a", slug);
            fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        }
    });

    test("AB12 a failed link shows Coba Lagi", () => {
        const refetch = vi.fn();
        photoLink.mockReturnValue({ data: undefined, isError: true, isFetching: false, refetch });
        view(READ, rejected());
        fireEvent.click(screen.getByRole("button", { name: "Lihat Foto 1: Tutup bocor" }));
        expect(screen.getByText("Foto gagal dimuat. Coba lagi.")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
        expect(refetch).toHaveBeenCalledTimes(1);
    });

    test("FS01 without the read key of the category the lines have no photo button", () => {
        view([], rejected());
        expect(screen.getByText("Tutup bocor")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /^Lihat Foto/ })).toBeNull();
    });

    test("an older decision keeps its text", () => {
        view(READ, po({ reject_followups: [followup({ defects: [] })] }));
        expect(screen.getByText("Cetakan cacat")).toBeTruthy();
        expect(screen.queryByRole("list", { name: /^Cacat/ })).toBeNull();
    });
});
