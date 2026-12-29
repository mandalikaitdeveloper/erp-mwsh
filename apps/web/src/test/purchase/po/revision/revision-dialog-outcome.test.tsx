// @vitest-environment jsdom
// PU3 T58 (FQ08, DS-M07, FS10, FS12): the lost-answer hand-off of the three revision dialogs. A host that owns the attempt slot stays
// mounted when the dialog goes away, as the PO detail page will (T76); the restored dialog reads the same attempt.
import { useState } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiOutcomeUnknownError } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { PurchaseOrderRevisionCommand, PurchaseOrderRevisionCommandTarget } from "@/features/purchase/po/revision/use.revision";
import { buildPurchaseOrder } from "../fixtures";
import { buildPendingRevision, buildRevisionDetail, wrapper } from "./revision-dialog.fixtures";

const approveMock = vi.fn();
const returnMock = vi.fn();
const withdrawMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: (...args: unknown[]) => approveMock(...args),
    returnRevision: (...args: unknown[]) => returnMock(...args),
    withdrawRevision: (...args: unknown[]) => withdrawMock(...args),
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { RevisionApproveDialog } from "@/features/purchase/po/revision/components/revision-approve-dialog";
import { RevisionReturnDialog } from "@/features/purchase/po/revision/components/revision-return-dialog";
import { RevisionWithdrawDialog } from "@/features/purchase/po/revision/components/revision-withdraw-dialog";

const po = { ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), po_number: "POL20270110001" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lost = () => new ApiOutcomeUnknownError("network", new TypeError("offline"));
const pdf = new File(["%PDF-1.4 ok"], "po.pdf", { type: "application/pdf" });

type Kind = "approve" | "return" | "withdraw";
const control: { setMounted: (mounted: boolean) => void } = { setMounted: () => undefined };

/** The page that stays: it owns the slot and mounts the dialog; the dialog leaves when it closes. */
function Host({ kind }: { kind: Kind }) {
    const slot = useCommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>();
    const [mounted, setMounted] = useState(true);
    control.setMounted = setMounted;
    if (!mounted) return <p>Halaman PO</p>;
    const close = (open: boolean) => { if (!open) setMounted(false); };
    if (kind === "approve") return <RevisionApproveDialog open onOpenChange={close} po={po} revision={buildRevisionDetail()} slot={slot} />;
    if (kind === "return") return <RevisionReturnDialog open onOpenChange={close} po={po} revision={buildRevisionDetail()} slot={slot} />;
    return <RevisionWithdrawDialog open onOpenChange={close} po={po} pending={buildPendingRevision()} slot={slot} />;
}

const CASES: ReadonlyArray<{ kind: Kind; mock: typeof approveMock; confirm: string; title: string; body: Record<string, unknown>; fill: () => void; fieldGone: () => void }> = [
    {
        kind: "approve", mock: approveMock, confirm: "Setujui", title: "Revisi disetujui",
        body: { document: pdf },
        fill: () => {
            const region = screen.getByText("Dokumen PO TTD CSCO").closest("[data-slot='revision-document-field']") as HTMLElement;
            fireEvent.change(region.querySelector("input[type='file']") as HTMLInputElement, { target: { files: [pdf] } });
        },
        fieldGone: () => expect(screen.queryByRole("button", { name: "Pilih File" })).toBeNull(),
    },
    {
        kind: "return", mock: returnMock, confirm: "Kembalikan", title: "Revisi dikembalikan",
        body: { reason: "Harga belum disepakati" },
        fill: () => fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Harga belum disepakati" } }),
        fieldGone: () => expect(screen.queryByLabelText(/Alasan/)).toBeNull(),
    },
    {
        kind: "withdraw", mock: withdrawMock, confirm: "Tarik", title: "Revisi ditarik",
        body: { reason: "Salah input" },
        fill: () => fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Salah input" } }),
        fieldGone: () => expect(screen.queryByLabelText(/Alasan/)).toBeNull(),
    },
];

beforeEach(() => {
    for (const mock of [approveMock, returnMock, withdrawMock, notifyMock]) mock.mockReset();
});

describe.each(CASES)("$kind dialog: lost answer hand-off (FQ08)", ({ kind, mock, confirm, title, body, fill, fieldGone }) => {
    test("a lost answer makes the dialog read-only; the restored dialog resends the same body and key and closes once", async () => {
        mock.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ ...po, split: null });
        const Wrapper = wrapper();
        render(<Wrapper><Host kind={kind} /></Wrapper>);
        fill();
        fireEvent.click(screen.getByRole("button", { name: confirm }));

        // Uncertain: the form is read-only, only "Kirim Ulang" and "Tutup" remain, and nothing else was sent.
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.queryByRole("button", { name: confirm })).toBeNull();
        fieldGone();
        expect(mock).toHaveBeenCalledTimes(1);

        // The dialog leaves and comes back (the page keeps the attempt): it still shows the uncertain state, and no new send went out.
        act(() => control.setMounted(false));
        expect(screen.getByText("Halaman PO")).toBeDefined();
        act(() => control.setMounted(true));
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.queryByRole("button", { name: confirm })).toBeNull();
        expect(mock).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(mock).toHaveBeenCalledTimes(2));
        const key = (mock.mock.calls[0] as [string, string, { idempotency_key: string }])[2].idempotency_key;
        expect(key).toMatch(UUID);
        // The exact call list (FQ07): the same PO, revision, body, and key twice; the per-send guard is a function.
        expect(mock.mock.calls).toEqual([
            [po.slug, "rev-1", { ...body, idempotency_key: key }, expect.any(Function)],
            [po.slug, "rev-1", { ...body, idempotency_key: key }, expect.any(Function)],
        ]);
        await waitFor(() => expect(screen.getByText("Halaman PO")).toBeDefined());
        expect(notifyMock).toHaveBeenCalledTimes(1);
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title }));
    });
});
