// @vitest-environment jsdom
// PU3 T58 (BR29, AC41, AC42): the "Tarik Revisi" dialog shows the summary, needs a reason, and maps a 403.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { formatWib } from "@/lib/utils";
import { buildPurchaseOrder } from "../fixtures";
import { buildPendingRevision, refusal, wrapper } from "./revision-dialog.fixtures";

const withdrawMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: vi.fn(),
    returnRevision: vi.fn(),
    withdrawRevision: (...args: unknown[]) => withdrawMock(...args),
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { RevisionWithdrawDialog } from "@/features/purchase/po/revision/components/revision-withdraw-dialog";

const po = { ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), po_number: "POL20270110001" };
const setup = (options: { onOpenChange?: () => void; onReload?: () => void } = {}) => {
    const Wrapper = wrapper();
    return render(<Wrapper><RevisionWithdrawDialog open onOpenChange={options.onOpenChange ?? vi.fn()} po={po} pending={buildPendingRevision()} onReload={options.onReload} /></Wrapper>);
};
const typeReason = (value: string) => fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value } });

beforeEach(() => {
    withdrawMock.mockReset();
    notifyMock.mockReset();
});

describe("RevisionWithdrawDialog", () => {
    test("AC41: shows the summary and what stays", () => {
        setup();
        const text = document.body.textContent ?? "";
        expect(text).toContain("Revisi");
        expect(text).toContain("Salah input harga");
        expect(text).toContain("Budi");
        expect(text).toContain(formatWib(new Date("2026-12-30T02:10:00.000Z")));
        expect(text).toContain("PO tetap seperti sekarang. Revisi keluar dari daftar persetujuan.");
    });

    test("a withdraw without a reason sends nothing", async () => {
        setup();
        fireEvent.click(screen.getByRole("button", { name: "Tarik" }));
        await waitFor(() => expect(document.body.textContent).toMatch(/alasan/i));
        expect(withdrawMock).not.toHaveBeenCalled();
    });

    test("AC41: a withdraw sends the reason and one key, closes, and toasts Revisi ditarik", async () => {
        withdrawMock.mockResolvedValue(po);
        const onOpenChange = vi.fn();
        setup({ onOpenChange });
        typeReason("Salah input");
        fireEvent.click(screen.getByRole("button", { name: "Tarik" }));
        await waitFor(() => expect(withdrawMock).toHaveBeenCalledTimes(1));
        const [slug, revisionSlug, body] = withdrawMock.mock.calls[0] as [string, string, { reason: string; idempotency_key: string }];
        expect([slug, revisionSlug, body.reason]).toEqual([po.slug, "rev-1", "Salah input"]);
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Revisi ditarik" }));
    });

    test("AC42: a 403 shows that the user cannot withdraw this revision", async () => {
        withdrawMock.mockRejectedValue(refusal(403, "FORBIDDEN", "Akses ditolak"));
        setup();
        typeReason("Salah input");
        fireEvent.click(screen.getByRole("button", { name: "Tarik" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Anda tidak dapat menarik revisi ini");
    });

    test("AC42: a 409 not pending shows that the revision was decided with Muat Ulang", async () => {
        withdrawMock.mockRejectedValue(refusal(409, "PO_REVISION_NOT_PENDING"));
        const onReload = vi.fn();
        setup({ onReload });
        typeReason("Salah input");
        fireEvent.click(screen.getByRole("button", { name: "Tarik" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Revisi sudah diputuskan");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(onReload).toHaveBeenCalledTimes(1);
    });
});
