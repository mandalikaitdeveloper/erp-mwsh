// @vitest-environment jsdom
// PU3 T58 (BR21, AB1): the "Kembalikan Revisi" dialog needs a reason and toasts the result.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore } from "jotai";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { buildPurchaseOrder } from "../fixtures";
import { buildRevisionDetail, refusal, wrapper } from "./revision-dialog.fixtures";

const returnMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: vi.fn(),
    returnRevision: (...args: unknown[]) => returnMock(...args),
    withdrawRevision: vi.fn(),
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { RevisionReturnDialog } from "@/features/purchase/po/revision/components/revision-return-dialog";

const po = { ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), po_number: "POL20270110001" };
const setup = (revision = buildRevisionDetail(), options: { store?: ReturnType<typeof createStore>; onOpenChange?: () => void; onReload?: () => void } = {}) => {
    const Wrapper = wrapper(options.store);
    return render(<Wrapper><RevisionReturnDialog open onOpenChange={options.onOpenChange ?? vi.fn()} po={po} revision={revision} onReload={options.onReload} /></Wrapper>);
};
const typeReason = (value: string) => fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value } });

beforeEach(() => {
    returnMock.mockReset();
    notifyMock.mockReset();
});

describe("RevisionReturnDialog", () => {
    test("a return without a reason shows the field message and sends nothing", async () => {
        setup();
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan" }));
        await waitFor(() => expect(document.body.textContent).toMatch(/alasan/i));
        expect(returnMock).not.toHaveBeenCalled();
    });

    test("BR21: a return sends the reason and one key, closes, and toasts Revisi dikembalikan", async () => {
        returnMock.mockResolvedValue(po);
        const onOpenChange = vi.fn();
        setup(buildRevisionDetail(), { onOpenChange });
        typeReason("Harga belum disepakati");
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan" }));
        await waitFor(() => expect(returnMock).toHaveBeenCalledTimes(1));
        const [slug, revisionSlug, body] = returnMock.mock.calls[0] as [string, string, { reason: string; idempotency_key: string }];
        expect([slug, revisionSlug, body.reason]).toEqual([po.slug, "rev-1", "Harga belum disepakati"]);
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Revisi dikembalikan" }));
    });

    test("a 409 not pending shows that the revision was decided", async () => {
        returnMock.mockRejectedValue(refusal(409, "PO_REVISION_NOT_PENDING"));
        const onReload = vi.fn();
        setup(buildRevisionDetail(), { onReload });
        typeReason("Alasan");
        fireEvent.click(screen.getByRole("button", { name: "Kembalikan" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Revisi sudah diputuskan");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(onReload).toHaveBeenCalledTimes(1);
    });

    test("AB1: nothing shows when the viewer cannot decide or acts as another user", () => {
        const first = setup(buildRevisionDetail({ viewer_can_decide: false }));
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
        first.unmount();
        const store = createStore();
        store.set(actAsTokenAtom, "act-as-token");
        setup(buildRevisionDetail(), { store });
        expect(screen.queryByRole("button", { name: "Kembalikan" })).toBeNull();
    });
});
