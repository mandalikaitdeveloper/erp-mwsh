// @vitest-environment jsdom
// PU3 T58 (BR21, BR22, BR23, BR25, AC28, AC31, AC32, AC34, AC36, AB1): the "Setujui Revisi" dialog asks for the signed documents by type.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore } from "jotai";
import { actAsTokenAtom } from "@/features/auth/auth.store";
import { buildPurchaseOrder } from "../fixtures";
import { buildRevisionDetail, refusal, wrapper } from "./revision-dialog.fixtures";

const approveMock = vi.fn();
const notifyMock = vi.fn();

vi.mock("@/features/purchase/po/revision/revision.service", () => ({
    approveRevision: (...args: unknown[]) => approveMock(...args),
    returnRevision: vi.fn(),
    withdrawRevision: vi.fn(),
    listRevisions: vi.fn(),
    getRevision: vi.fn(),
}));
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => notifyMock };
});

import { RevisionApproveDialog } from "@/features/purchase/po/revision/components/revision-approve-dialog";

const po = { ...buildPurchaseOrder({ status: "ORDERED", items: [{ rmSlug: "rm-a", qty: 10, price: 3 }] }), po_number: "POL20270110001" };
const pdf = (name: string) => new File(["%PDF-1.4 ok"], name, { type: "application/pdf" });
const attach = (label: RegExp | string, file: File) => {
    const region = screen.getByText(label).closest("[data-slot='revision-document-field']") as HTMLElement;
    fireEvent.change(region.querySelector("input[type='file']") as HTMLInputElement, { target: { files: [file] } });
};
const setup = (revision = buildRevisionDetail(), options: { store?: ReturnType<typeof createStore>; onOpenChange?: () => void } = {}) => {
    const Wrapper = wrapper(options.store);
    return render(<Wrapper><RevisionApproveDialog open onOpenChange={options.onOpenChange ?? vi.fn()} po={po} revision={revision} /></Wrapper>);
};

beforeEach(() => {
    approveMock.mockReset();
    notifyMock.mockReset();
});

describe("RevisionApproveDialog", () => {
    test("AC28: an AMEND shows one field and the summary with the count and the totals", () => {
        setup();
        expect(screen.getByText("Dokumen PO TTD CSCO")).toBeDefined();
        expect(document.querySelectorAll("[data-slot='revision-document-field']").length).toBe(1);
        const text = document.body.textContent ?? "";
        expect(text).toContain("Ringkasan perubahan: 3 field berubah");
        expect(text).toMatch(/Rp\s?100\.000\.000/);
        expect(text).toMatch(/Rp\s?95\.000\.000/);
    });

    test("AC36: a SPLIT shows PO A and PO B and Setujui stays disabled until both are attached", () => {
        setup(buildRevisionDetail({ type: "SPLIT" }));
        expect(screen.getByText("Dokumen PO TTD CSCO PO A")).toBeDefined();
        expect(screen.getByText("Dokumen PO TTD CSCO PO B")).toBeDefined();
        const button = screen.getByRole("button", { name: "Setujui" }) as HTMLButtonElement;
        expect(button.disabled).toBe(true);
        attach("Dokumen PO TTD CSCO PO A", pdf("a.pdf"));
        expect((screen.getByRole("button", { name: "Setujui" }) as HTMLButtonElement).disabled).toBe(true);
        attach("Dokumen PO TTD CSCO PO B", pdf("b.pdf"));
        expect((screen.getByRole("button", { name: "Setujui" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("AC32: a CANCEL_REMAINDER shows no field and the text, and Setujui is enabled", () => {
        setup(buildRevisionDetail({ type: "CANCEL_REMAINDER" }));
        expect(screen.getByText("Tidak perlu dokumen baru")).toBeDefined();
        expect(document.querySelectorAll("[data-slot='revision-document-field']").length).toBe(0);
        expect((screen.getByRole("button", { name: "Setujui" }) as HTMLButtonElement).disabled).toBe(false);
    });

    test("AC28: approving sends the document with one key, closes the dialog, and toasts", async () => {
        approveMock.mockResolvedValue({ ...po, split: null });
        const onOpenChange = vi.fn();
        setup(buildRevisionDetail(), { onOpenChange });
        attach("Dokumen PO TTD CSCO", pdf("po.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
        const [slug, revisionSlug, body] = approveMock.mock.calls[0] as [string, string, { document?: File; document_b?: File; idempotency_key: string }];
        expect([slug, revisionSlug]).toEqual([po.slug, "rev-1"]);
        expect(body.document?.name).toBe("po.pdf");
        expect(body.document_b).toBeUndefined();
        expect(body.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Revisi disetujui" }));
    });

    test("AC34: a split approve sends both files and toasts the two numbers", async () => {
        approveMock.mockResolvedValue({
            ...po,
            po_number: "POL20270110001-A",
            split: { base_number: "POL20270110001", suffix: "A", family: [
                { slug: "po-a", po_number: "POL20270110001-A", status: "ORDERED" },
                { slug: "po-b", po_number: "POL20270110001-B", status: "ORDERED" },
            ] },
        });
        setup(buildRevisionDetail({ type: "SPLIT" }));
        attach("Dokumen PO TTD CSCO PO A", pdf("a.pdf"));
        attach("Dokumen PO TTD CSCO PO B", pdf("b.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(1));
        const body = approveMock.mock.calls[0]?.[2] as { document?: File; document_b?: File };
        expect([body.document?.name, body.document_b?.name]).toEqual(["a.pdf", "b.pdf"]);
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "PO dipisah menjadi POL20270110001-A dan POL20270110001-B" })));
    });

    test("BB56: a second split of a split PO toasts PO A and the new child -C", async () => {
        approveMock.mockResolvedValue({
            ...po,
            po_number: "POL20270110001-A",
            split: { base_number: "POL20270110001", suffix: "A", family: [
                { slug: "po-a", po_number: "POL20270110001-A", status: "ORDERED" },
                { slug: "po-b", po_number: "POL20270110001-B", status: "ORDERED" },
                { slug: "po-c", po_number: "POL20270110001-C", status: "ORDERED" },
            ] },
        });
        setup(buildRevisionDetail({ type: "SPLIT" }));
        attach("Dokumen PO TTD CSCO PO A", pdf("a.pdf"));
        attach("Dokumen PO TTD CSCO PO B", pdf("b.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(notifyMock).toHaveBeenCalledWith(expect.objectContaining({ title: "PO dipisah menjadi POL20270110001-A dan POL20270110001-C" })));
    });

    test("AC31: a 409 guard failure shows details.message and that the revision keeps waiting", async () => {
        approveMock.mockRejectedValue(refusal(409, "PO_REVISION_GUARD_FAILED", "Guard gagal", { code: "QTY_BELOW_RECEIVED", message: "Qty baris Botol 30 ml di bawah qty diterima" }));
        const onOpenChange = vi.fn();
        setup(buildRevisionDetail(), { onOpenChange });
        attach("Dokumen PO TTD CSCO", pdf("po.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Qty baris Botol 30 ml di bawah qty diterima");
        expect(alert.textContent).toContain("Revisi tetap menunggu");
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    test("a 409 not pending shows that the revision was decided with Muat Ulang", async () => {
        approveMock.mockRejectedValue(refusal(409, "PO_REVISION_NOT_PENDING"));
        const onReload = vi.fn();
        const Wrapper = wrapper();
        render(<Wrapper><RevisionApproveDialog open onOpenChange={vi.fn()} po={po} revision={buildRevisionDetail({ type: "CANCEL_REMAINDER" })} onReload={onReload} /></Wrapper>);
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Revisi sudah diputuskan");
        fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
        expect(onReload).toHaveBeenCalledTimes(1);
    });

    test("a refused file after an error gets a new key on the next send", async () => {
        approveMock.mockRejectedValueOnce(refusal(422, "SIGNED_DOCUMENT_INVALID", "Dokumen tidak valid")).mockResolvedValueOnce({ ...po, split: null });
        setup();
        attach("Dokumen PO TTD CSCO", pdf("one.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await screen.findByText("Dokumen tidak valid");
        attach("Dokumen PO TTD CSCO", pdf("two.pdf"));
        fireEvent.click(screen.getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(approveMock).toHaveBeenCalledTimes(2));
        const keys = approveMock.mock.calls.map((call) => (call[2] as { idempotency_key: string }).idempotency_key);
        expect(keys[0]).not.toBe(keys[1]);
    });

    test("AB1: nothing shows when the viewer cannot decide or acts as another user", () => {
        const first = setup(buildRevisionDetail({ viewer_can_decide: false }));
        expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
        first.unmount();
        const store = createStore();
        store.set(actAsTokenAtom, "act-as-token");
        setup(buildRevisionDetail(), { store });
        expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    });
});
