// @vitest-environment jsdom
// T63 (BR17, AC24 screen part, DS-M07, DS-M06): the Hapus Draft dialog asks for a reason when the draft holds a
// Recommendation line, keeps the same body for "Kirim Ulang", and reads a 404 after the resend as "Draft sudah dihapus".
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const deleteDraftMock = vi.fn();
const detailMock = vi.fn();
const setErrorMock = vi.fn();

vi.mock("@/features/purchase/po/po.service", () => ({
    deleteDraft: (...args: unknown[]) => deleteDraftMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => setErrorMock };
});

import { PoDeleteDraftDialog } from "@/features/purchase/po/components/po-delete-draft-dialog";
import { buildPurchaseOrder } from "../fixtures";

const draft = (overrides: Partial<ResponsePurchaseOrderDTO> = {}): ResponsePurchaseOrderDTO => ({
    ...buildPurchaseOrder({ status: "DRAFT" }),
    slug: "po-a",
    version: 3,
    ...overrides,
});
const recommendationDraft = (overrides: Partial<ResponsePurchaseOrderDTO> = {}) => draft({ has_recommendation_lines: true, ...overrides });

const onOpenChange = vi.fn();
const onDeleted = vi.fn();

function renderDialog(po: ResponsePurchaseOrderDTO) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    const element = (current: ResponsePurchaseOrderDTO) => <PoDeleteDraftDialog po={current} open onOpenChange={onOpenChange} onDeleted={onDeleted} />;
    const view = render(element(po), { wrapper });
    return { ...view, queryClient, update: (next: ResponsePurchaseOrderDTO) => view.rerender(element(next)) };
}

const reasonBox = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const confirm = () => screen.getByRole("button", { name: "Hapus Draf" });
const lostAnswer = () => new ApiOutcomeUnknownError("network", new Error("offline"));
const apiError = (status: number, message: string, body: unknown) => new ApiClientError(status, message, body);
// The third argument of the service is the identity guard of the transport; the tests compare the slug and the body.
const sent = () => deleteDraftMock.mock.calls.map(([slug, body]) => [slug, body]);

beforeEach(() => {
    deleteDraftMock.mockReset();
    detailMock.mockReset();
    setErrorMock.mockReset();
    onOpenChange.mockReset();
    onDeleted.mockReset();
});

describe("PoDeleteDraftDialog: the reason (BR17, AC24 screen part)", () => {
    test("AC24: Given a Recommendation draft, when the reason is empty, then the field shows 'Alasan penghapusan wajib diisi' and nothing is sent", async () => {
        renderDialog(recommendationDraft());
        fireEvent.click(confirm());
        expect(await screen.findByText("Alasan penghapusan wajib diisi")).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();
        expect(onDeleted).not.toHaveBeenCalled();
    });

    test("AC24: Given a Recommendation draft, when the reason is only spaces, then it counts as empty", async () => {
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "   " } });
        fireEvent.click(confirm());
        expect(await screen.findByText("Alasan penghapusan wajib diisi")).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();
    });

    test("BR17: Given a Recommendation draft and a reason, then the body holds the trimmed reason and the version of the draft, and the list opens after the answer", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "  Salah supplier  " } });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3, reason: "Salah supplier" }]]);
    });

    test("m2-R1-F4: the textarea counts the normalized text, so 499 letters, a line break, and one letter are kept whole and sent", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(recommendationDraft());
        const pasted = `${"a".repeat(499)}\nb`;
        fireEvent.change(reasonBox(), { target: { value: pasted } });

        expect(reasonBox().hasAttribute("maxlength")).toBe(false);
        expect(reasonBox().value).toBe(pasted);
        expect(screen.getByText("500/500")).toBeDefined();
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3, reason: pasted }]]);
    });

    test("m2-R1-F4: a reason over 500 normalized characters shows the contract message and sends nothing", async () => {
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: `${"a".repeat(500)}\nb` } });

        expect(screen.getByText("501/500")).toBeDefined();
        fireEvent.click(confirm());
        expect(await screen.findByText("Catatan penghapusan maksimal 500 karakter")).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();
    });

    test("BR17: Given a draft with no Recommendation line, when the reason stays empty, then the delete goes with the version alone", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(draft());
        expect(screen.queryByText("Alasan penghapusan wajib diisi")).toBeNull();
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3 }]]);
    });

    test("BR17: Given a draft with no Recommendation line and a typed reason, then the reason is sent", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(draft({ has_recommendation_lines: false }));
        fireEvent.change(reasonBox(), { target: { value: "Dobel input" } });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3, reason: "Dobel input" }]]);
    });

    test("AB6: Given a 400 for the reason from the server, then the field shows the server message and the dialog stays open", async () => {
        deleteDraftMock.mockRejectedValue(apiError(400, "Validasi gagal", { success: false, details: [{ path: ["reason"], message: "Alasan penghapusan wajib diisi" }] }));
        renderDialog(draft());
        fireEvent.click(confirm());
        expect(await screen.findByText("Alasan penghapusan wajib diisi")).toBeDefined();
        expect(onDeleted).not.toHaveBeenCalled();
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });

    test("Given a first-attempt 404, then the server message shows and it is not read as a deleted draft", async () => {
        deleteDraftMock.mockRejectedValue(apiError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" }));
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "Salah" } });
        fireEvent.click(confirm());
        expect((await screen.findByRole("alert")).textContent).toContain("PO tidak ditemukan");
        expect(screen.queryByText("Draft sudah dihapus")).toBeNull();
    });
});

describe("PoDeleteDraftDialog: version conflict", () => {
    test("Given a 409 stale version, then a toast tells the user, the draft reloads, and the next send uses the new version", async () => {
        deleteDraftMock.mockRejectedValueOnce(apiError(409, "Versi berubah", { success: false, code: "VERSION_CONFLICT" }));
        detailMock.mockResolvedValue(recommendationDraft({ version: 5 }));
        const view = renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "Salah" } });
        fireEvent.click(confirm());
        await waitFor(() => expect(setErrorMock).toHaveBeenCalledWith({ message: "Versi PO sudah berubah. Data dimuat ulang. Periksa lalu hapus lagi." }));
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-a"));

        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 5 });
        view.update(recommendationDraft({ version: 5 }));
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()[1]).toEqual(["po-a", { expected_version: 5, reason: "Salah" }]);
    });
});

describe("PoDeleteDraftDialog: lost answer (DS-M07, FF02)", () => {
    const loseFirstAnswer = async (view: ReturnType<typeof renderDialog>) => {
        deleteDraftMock.mockRejectedValueOnce(lostAnswer());
        fireEvent.change(reasonBox(), { target: { value: "Salah supplier" } });
        fireEvent.click(confirm());
        await screen.findByText("Status penyimpanan belum pasti");
        return view;
    };

    test("Given a lost answer, then the dialog stays open as uncertain: fields read-only, 'Kirim Ulang' replaces the confirm, and the list does not open", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        expect(screen.getByText(/Server belum memberi jawaban yang dapat dibaca/)).toBeDefined();
        expect(reasonBox().readOnly).toBe(true);
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Hapus Draf" })).toBeNull();
        expect(onDeleted).not.toHaveBeenCalled();
        expect(setErrorMock).not.toHaveBeenCalled();
    });

    test("Given a lost answer and a refetched draft with a new version, when 'Kirim Ulang' is pressed, then it sends the same body with the original expected_version", async () => {
        const view = await loseFirstAnswer(renderDialog(recommendationDraft()));
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        view.update(recommendationDraft({ version: 4 }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(deleteDraftMock).toHaveBeenCalledTimes(2);
        expect(sent()[1]).toEqual(sent()[0]);
        expect(sent()[1]).toEqual(["po-a", { expected_version: 3, reason: "Salah supplier" }]);
    });

    test("AC24: Given a lost answer, when 'Kirim Ulang' answers 404, then the dialog reads 'Draft sudah dihapus' and offers the list", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        deleteDraftMock.mockRejectedValueOnce(apiError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Draft sudah dihapus")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Kirim Ulang" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Kembali ke Daftar" }));
        expect(onDeleted).toHaveBeenCalledTimes(1);
    });

    test("Given a lost answer, when 'Kirim Ulang' is lost again, then the dialog stays uncertain", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        deleteDraftMock.mockRejectedValueOnce(lostAnswer());
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(deleteDraftMock).toHaveBeenCalledTimes(2));
        expect(await screen.findByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();
    });

    test("Given a lost answer, when the user closes the dialog, then it asks 'Tutup tanpa memastikan status?' and 'Batal' keeps it open", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const ask = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(within(ask).getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tutup tanpa memastikan status?" })).toBeNull());
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });

    test("Given a lost answer, when the user confirms 'Tutup', then the dialog closes without a delete request", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const ask = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(ask).getByRole("button", { name: "Tutup" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);
    });

    test("DS-M07: Given a lost answer, when 'Periksa Data' finds the draft gone (404), then the dialog reads 'Draft sudah dihapus'", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        detailMock.mockRejectedValueOnce(apiError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" }));
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        expect(await screen.findByText("Draft sudah dihapus")).toBeDefined();
        expect(deleteDraftMock).toHaveBeenCalledTimes(1);
    });

    test("DS-M07, P2-R1-F2, P2-R1-F10: Given a lost answer, when 'Periksa Data' reads a newer version, then the next confirmation sends that version at once", async () => {
        const view = await loseFirstAnswer(renderDialog(recommendationDraft({ version: 3 })));
        detailMock.mockResolvedValueOnce(recommendationDraft({ version: 5 }));
        fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(screen.queryByText("Status penyimpanan belum pasti")).toBeNull());
        expect(reasonBox().readOnly).toBe(false);
        // The check stored the fresh detail in the cache, and the page renders it as the new `po`. The user asked for that check,
        // so the next click confirms the new version without a second question.
        view.update(recommendationDraft({ version: 5 }));
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 5 });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()[1]).toEqual(["po-a", { expected_version: 5, reason: "Salah supplier" }]);
    });

    test("P2-R1-F1: Given a 502 without a body, then the dialog shows the uncertain state, not a failure message", async () => {
        deleteDraftMock.mockRejectedValueOnce(new ApiClientError(502, "Bad Gateway"));
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "Salah supplier" } });
        fireEvent.click(confirm());
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeDefined();
        expect(screen.queryByText("Bad Gateway")).toBeNull();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
    });

    test("P2-R1-F1: Given a 429 on 'Kirim Ulang', then the button stays and the next click sends the first body again", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        deleteDraftMock.mockRejectedValueOnce(apiError(429, "Terlalu banyak permintaan", { success: false, code: "RATE_LIMITED" }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        expect(await screen.findByText("Terlalu banyak permintaan")).toBeDefined();
        expect(screen.getByText("Status penyimpanan belum pasti")).toBeDefined();

        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([
            ["po-a", { expected_version: 3, reason: "Salah supplier" }],
            ["po-a", { expected_version: 3, reason: "Salah supplier" }],
            ["po-a", { expected_version: 3, reason: "Salah supplier" }],
        ]);
    });

    test("P2-R1-F4: Given 'Draft sudah dihapus', then Escape leaves for the list like the button does", async () => {
        await loseFirstAnswer(renderDialog(recommendationDraft()));
        deleteDraftMock.mockRejectedValueOnce(apiError(404, "PO tidak ditemukan", { success: false, error: "NotFoundError", code: "NOT_FOUND" }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await screen.findByText("Draft sudah dihapus");
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        expect(onDeleted).toHaveBeenCalledTimes(1);
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
    });
});

describe("PoDeleteDraftDialog: the confirmation reads one detail (P2-R2-F3, FD05)", () => {
    test("a newer draft on the screen than the one the dialog opened on is not deleted unseen: the first click asks again, the second sends the new version", async () => {
        const view = renderDialog(recommendationDraft({ version: 3 }));
        fireEvent.change(reasonBox(), { target: { value: "Salah supplier" } });
        view.update(recommendationDraft({ version: 5 }));
        fireEvent.click(confirm());

        expect(await screen.findByText(/Draf berubah/)).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();

        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 5 });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 5, reason: "Salah supplier" }]]);
    });

    test("the reason rule of the shown draft decides: a draft that now holds a Recommendation line asks for the reason", async () => {
        const view = renderDialog(draft({ version: 3, has_recommendation_lines: false }));
        view.update(recommendationDraft({ version: 3 }));
        expect(await screen.findByText("Alasan *")).toBeDefined();
    });

    test("a detail that did not change between the open and the click sends at once (regression)", async () => {
        deleteDraftMock.mockResolvedValueOnce({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(draft({ version: 3 }));
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3 }]]);
    });
});

describe("PoDeleteDraftDialog: the form and the confirmation (P2-R1-F7, P2-R1-F8)", () => {
    test("P2-R1-F8: the dialog asks 'Hapus Draf PO ini?' and offers 'Hapus Draf' and 'Batal'", () => {
        renderDialog(draft());
        expect(screen.getByRole("dialog", { name: "Hapus Draf PO ini?" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Hapus Draf" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Batal" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Ya, Hapus Draf" })).toBeNull();
    });

    test("P2-R1-F8: the uncertain notice comes before the reason field", async () => {
        deleteDraftMock.mockRejectedValueOnce(lostAnswer());
        renderDialog(recommendationDraft());
        fireEvent.change(reasonBox(), { target: { value: "Salah supplier" } });
        fireEvent.click(confirm());
        const notice = await screen.findByText("Status penyimpanan belum pasti");
        // eslint-disable-next-line no-bitwise -- the DOM position mask of compareDocumentPosition
        expect(notice.compareDocumentPosition(reasonBox()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    test("P2-R1-F7: a reason of more than 500 characters is refused by the shared limit, and nothing is sent", async () => {
        renderDialog(draft());
        fireEvent.change(reasonBox(), { target: { value: "x".repeat(501) } });
        fireEvent.click(confirm());
        // The limit and its text come from the shared delete contract (P2-R2-F8).
        expect(await screen.findByText("Catatan penghapusan maksimal 500 karakter")).toBeDefined();
        expect(deleteDraftMock).not.toHaveBeenCalled();
    });

    test("P2-R1-F7: a reason of exactly 500 characters is accepted and trimmed", async () => {
        deleteDraftMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 3 });
        renderDialog(draft());
        fireEvent.change(reasonBox(), { target: { value: ` ${"x".repeat(500)} ` } });
        fireEvent.click(confirm());
        await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
        expect(sent()).toEqual([["po-a", { expected_version: 3, reason: "x".repeat(500) }]]);
    });
});
