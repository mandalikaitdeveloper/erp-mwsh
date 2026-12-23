// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { ResponsePurchaseRejectFollowupSchema } from "@erp/shared/purchase/po/reject-followup/reject-followup.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { currentUserAtom } from "@/features/auth/auth.store";
import { wireItemFields } from "@/test/qc/qc.fixtures";

const { photoLink } = vi.hoisted(() => ({ photoLink: vi.fn() }));
vi.mock("@/features/purchase/po/use.po-reject-followup", () => ({
    useFormRejectFollowup: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useRejectPhotoLink: (...args: unknown[]) => photoLink(...args),
}));

import { PoRejectFollowups } from "@/features/purchase/po/components/po-reject-followups";

// special-test AC44 (lot of AC31): visual baris issue 3 (three lines of 1 Pcs) and the destructive "Uji Bocor" with baris issue 1.
// The lot is decided with REJECT 3. The follow-up read returns only the lines that make up REJECT (BR13): the destructive line
// "Bocor di segel" and its photo never reach the screen.
const line = (position: number, reason: string, special_test_position: number | null = null) => ({
    position, source: "SAMPLE", defect_qty: 1, reason, special_test_position,
    photos: [{ slug: `photo-${position}`, position: 1, original_name: `foto-${position}.jpg` }],
});
const VISUAL = [line(1, "Tutup retak"), line(2, "Label miring"), line(3, "Cetakan cacat")];
const followup = (defects: ReturnType<typeof line>[], reject_qty: number) => ResponsePurchaseRejectFollowupSchema.parse({
    slug: "fu-1", po_item_slug: "item-1", lot_code: "L1", qc_incoming_code: "QCI-1", reject_qty, qc_reason: null, defects,
    status: "PENDING", outcome: null, reason: null, decided_by: null, decided_at: null, voided_by: null, voided_at: null, voided_reason: null,
    viewer_can_follow_up: false,
});
// reason: a fixture of the fields this section reads; the rest of the PO response is not rendered here.
const po = (row: ReturnType<typeof followup>) => ({
    slug: "po-a", category: "LOCAL", status: "PARTIALLY_RECEIVED", version: 5,
    items: [{ slug: "item-1", ...wireItemFields({ sku: "BTL-50", name: "Botol 50 ml", unit: "Pcs" }) }],
    reject_followups: [row],
}) as unknown as ResponsePurchaseOrderDTO;

const view = (row: ReturnType<typeof followup>) => {
    const store = createStore();
    store.set(currentUserAtom, {
        id: "u1", email: "buyer@test.local", status: "ACTIVE", role: "STAFF", permissions: [PERMISSIONS.purchase.localRead],
        profile: { first_name: "Mika", last_name: null, photo: null },
    });
    render(<Provider store={store}><PoRejectFollowups po={po(row)} onReload={vi.fn()} /></Provider>);
};
const lines = () => within(screen.getByRole("list", { name: "Cacat L1" })).getAllByRole("listitem").map((item) => item.textContent);

beforeEach(() => {
    photoLink.mockReset();
    photoLink.mockReturnValue({ data: { url: "https://files.example.com/a.jpg" }, isError: false, isFetching: false, refetch: vi.fn() });
});

describe("special-test REJECT follow-up (AC44, BR13)", () => {
    test("AC44 shows the 3 visual lines of REJECT 3 with their photos, and not the line of the destructive test", () => {
        view(followup(VISUAL, 3));
        expect(screen.getByRole("cell", { name: "3 Pcs" })).toBeTruthy();
        expect(lines()).toEqual(["1 PcsTutup retakCacat sampelFoto 1", "1 PcsLabel miringCacat sampelFoto 1", "1 PcsCetakan cacatCacat sampelFoto 1"]);
        expect(screen.getAllByRole("button", { name: /^Lihat Foto/ }).map((button) => button.getAttribute("aria-label")))
            .toEqual(["Lihat Foto 1: Tutup retak", "Lihat Foto 1: Label miring", "Lihat Foto 1: Cetakan cacat"]);
        expect(screen.queryByText("Bocor di segel")).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: "Lihat Foto 1: Cetakan cacat" }));
        expect(photoLink).toHaveBeenLastCalledWith("po-a", "photo-3");
    });

    test("a line of a non-destructive special test makes up REJECT, so it shows with its photo (AC30 lot: 3 + 2 = REJECT 5)", () => {
        view(followup([...VISUAL, { ...line(4, "Segel lepas", 1), defect_qty: 2 }], 5));
        expect(lines()).toHaveLength(4);
        expect(lines()[3]).toBe("2 PcsSegel lepasCacat sampelFoto 1");
        expect(screen.getByRole("button", { name: "Lihat Foto 1: Segel lepas" })).toBeTruthy();
    });
});

// full-inspection BR19: the follow-up read adds the lines of each "Cek ulang" that counts. AC36 on a COUNT incoming: 5 issues in Cek 1, 0 in Cek 2.
describe("the issues of a Cek ulang in the REJECT follow-up (full-inspection AC42)", () => {
    test("lists the 5 issues with their reasons, and Purchasing opens their photos", () => {
        view(followup([{ ...line(1, "Tutup retak"), defect_qty: 3 }, { ...line(2, "Label miring"), defect_qty: 2 }], 5));
        expect(screen.getByRole("cell", { name: "5 Pcs" })).toBeTruthy();
        expect(lines()).toEqual(["3 PcsTutup retakCacat sampelFoto 1", "2 PcsLabel miringCacat sampelFoto 1"]);
        fireEvent.click(screen.getByRole("button", { name: "Lihat Foto 1: Label miring" }));
        expect(photoLink).toHaveBeenLastCalledWith("po-a", "photo-2");
        expect(screen.getByRole("img", { name: "Foto 1: Label miring" })).toBeTruthy();
    });
});
