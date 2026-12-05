/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConditionDetailScreen } from "@/features/warehouse/item-stock/condition/components/condition-detail-screen";
import { conditionDocument } from "./condition-fixtures";

const hooks = vi.hoisted(() => ({
    useConditionDetail: vi.fn(),
    downloadConditionAttachment: vi.fn(),
    useActionReverseCondition: vi.fn(() => ({
        status: "idle", isSaving: false, resending: false, canResend: false,
        submit: vi.fn(), resend: vi.fn(), error: null, attempt: null,
        firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn(),
    })),
}));
vi.mock("@/features/warehouse/item-stock/condition/use.condition", () => hooks);
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

it("shows the title row with the move, the facts, both balances, the related document, and no upload action (AC130)", () => {
    hooks.useConditionDetail.mockReturnValue({ isLoading: false, isError: false, data: { document: conditionDocument({ reversed_by: { slug: "reverse-1", document_number: "IRR-202612-00002" } }) } });
    render(<ConditionDetailScreen slug="irr-1" />);
    expect(screen.getByRole("heading", { level: 1, name: "IRR-202612-00001" })).toBeTruthy();
    for (const text of ["Good → Return", "Tanggal Kejadian", "2026-12-01", "Waktu Posting", "Jumlah", "Dibuat Oleh", "Good 10 ke 7", "Return 0 ke 3", "Tidak ada lampiran."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Perubahan Saldo Kondisi" })).toBeTruthy();
    const posting = screen.getByText("Waktu Posting").nextElementSibling;
    expect(posting?.textContent).not.toBe("2026-12-01");
    expect(posting?.textContent).toContain("2026");
    expect(screen.getByRole("link", { name: "IRR-202612-00002" }).getAttribute("href")).toContain("/warehouse/item-stock/fg/condition/reverse-1");
    expect(screen.queryByRole("button", { name: /unggah|hapus/i })).toBeNull();
});

it("shows a reversal with its own move text and both of its balances", () => {
    hooks.useConditionDetail.mockReturnValue({ isLoading: false, isError: false, data: { document: conditionDocument({
        operation: "REVERSAL", from_condition: "RETURN", to_condition: "GOOD",
        balances: [{ condition: "RETURN", before: 3, after: 0 }, { condition: "GOOD", before: 7, after: 10 }],
        reversal_of: { slug: "irr-1", document_number: "IRR-202612-00001" },
    }) } });
    render(<ConditionDetailScreen slug="irr-2" />);
    expect(screen.getByText("Balik: Return → Good")).toBeTruthy();
    expect(screen.getByText("Return 3 ke 0")).toBeTruthy();
    expect(screen.getByText("Good 7 ke 10")).toBeTruthy();
});

it("shows the load failure with navigation and retry", () => {
    const refetch = vi.fn();
    hooks.useConditionDetail.mockReturnValue({ isLoading: false, isError: true, refetch });
    render(<ConditionDetailScreen slug="irr-1" />);
    expect(screen.getByText("Dokumen kondisi gagal dimuat. Coba lagi.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dokumen Kondisi" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Riwayat Kondisi" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});

it("opens a download tab for an attachment", () => {
    hooks.useConditionDetail.mockReturnValue({ isLoading: false, isError: false, data: { document: conditionDocument({
        attachments: [{ slug: "file-1", title: "Bukti", original_name: "bukti.pdf", mime_type: "application/pdf", size_bytes: 100 }],
    }) } });
    const tab = {};
    vi.spyOn(window, "open").mockReturnValue(tab as Window);
    hooks.downloadConditionAttachment.mockResolvedValue(undefined);
    render(<ConditionDetailScreen slug="irr-1" />);
    expect(screen.getByText(/bukti.pdf/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    expect(hooks.downloadConditionAttachment).toHaveBeenCalledWith("irr-1", "file-1", tab);
    vi.restoreAllMocks();
});

it("shows blocked popup and failed download errors", async () => {
    const { Provider, createStore } = await import("jotai");
    const { errorAtom } = await import("@/shared/store");
    const { waitFor } = await import("@testing-library/react");
    const { ConditionAttachmentList } = await import("@/features/warehouse/item-stock/condition/components/condition-attachment-list");
    const store = createStore();
    const popup = vi.spyOn(window, "open").mockReturnValue(null);
    render(<Provider store={store}><ConditionAttachmentList slug="irr-1" attachments={[{ slug: "file-1", title: "Bukti", original_name: "bukti.pdf", size_bytes: 100, mime_type: "application/pdf" }]} /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    expect(store.get(errorAtom).message).toBe("Jendela unduhan diblokir. Izinkan pop-up, lalu coba lagi.");
    popup.mockReturnValue({} as Window);
    hooks.downloadConditionAttachment.mockRejectedValueOnce(new Error("failed"));
    fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Lampiran gagal diunduh. Coba lagi."));
    popup.mockRestore();
});
