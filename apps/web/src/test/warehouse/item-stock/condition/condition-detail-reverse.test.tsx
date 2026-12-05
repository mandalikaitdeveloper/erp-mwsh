/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConditionDetailScreen } from "@/features/warehouse/item-stock/condition/components/condition-detail-screen";
import { conditionDocument } from "./condition-fixtures";

const mocks = vi.hoisted(() => ({ useConditionDetail: vi.fn(), useActionReverseCondition: vi.fn(), has: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/condition/use.condition", () => mocks);
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: mocks.has }) }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink }));

const document = conditionDocument({ slug: "cond-1", document_number: "IRR-1" });
const uncertain = { status: "uncertain", isSaving: false, resending: false, canResend: true, attempt: { payload: { reason: "Rusak", expected_version: 1 } }, firstSendFailure: null, postReplayRejection: null };

it("shows Balik Dokumen only for an eligible document and the reversal key (AC130)", () => {
    mocks.useConditionDetail.mockReturnValue({ data: { document } });
    mocks.useActionReverseCondition.mockReturnValue({ status: "idle" });
    mocks.has.mockReturnValue(true);
    const view = render(<ConditionDetailScreen slug="cond-1" />);
    expect(screen.getByRole("button", { name: "Balik Dokumen" })).toBeTruthy();
    for (const change of [{ status: "REVERSED" }, { operation: "REVERSAL" }, { reversed_by: { slug: "r", document_number: "IRR-2" } }]) {
        mocks.useConditionDetail.mockReturnValue({ data: { document: conditionDocument({ ...change }) } });
        view.rerender(<ConditionDetailScreen slug="cond-1" />);
        expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
    }
    mocks.useConditionDetail.mockReturnValue({ data: { document } });
    mocks.has.mockReturnValue(false);
    view.rerender(<ConditionDetailScreen slug="cond-1" />);
    expect(screen.queryByRole("button", { name: "Balik Dokumen" })).toBeNull();
});

it("reverses a document: reason, expected version, and the success toast (AC130)", async () => {
    const { Provider, createStore } = await import("jotai");
    const { notificationAtom } = await import("@/shared/store");
    const store = createStore();
    const submit = vi.fn().mockResolvedValue({ sent: true });
    mocks.useConditionDetail.mockReturnValue({ data: { document: conditionDocument({ version: 4 }) } });
    mocks.useActionReverseCondition.mockReturnValue({ status: "idle", isSaving: false, resending: false, canResend: false, submit, resend: vi.fn(), error: null, attempt: null, firstSendFailure: null, postReplayRejection: null, acknowledge: vi.fn() });
    mocks.has.mockReturnValue(true);
    render(<Provider store={store}><ConditionDetailScreen slug="cond-1" /></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.change(screen.getByLabelText(/Alasan/), { target: { value: "Salah catat" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Balik Dokumen" }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ reason: "Salah catat", expected_version: 4 }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Dokumen kondisi dibalik"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the uncertain notice above the facts after the dialog closes", async () => {
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch: vi.fn() });
    mocks.useActionReverseCondition.mockReturnValue(uncertain);
    mocks.has.mockReturnValue(true);
    render(<ConditionDetailScreen slug="cond-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    const confirmation = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
    fireEvent.click(within(confirmation).getByRole("button", { name: "Tutup" }));
    const notice = await screen.findByText("Pembalikan IRR-1 belum dipastikan. Muat ulang halaman untuk memastikan.");
    expect(notice.compareDocumentPosition(screen.getByText("Tanggal Kejadian")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Muat Ulang" })).toBeTruthy();
});

it("discards an uncertain attempt when reload confirms reversal", async () => {
    const discard = vi.fn();
    const refetch = vi.fn().mockResolvedValue({ data: { document: conditionDocument({ status: "REVERSED", reversed_by: { slug: "reverse-1", document_number: "IRR-2" } }) } });
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseCondition.mockReturnValue({ status: "uncertain", discard });
    mocks.has.mockReturnValue(true);
    render(<ConditionDetailScreen slug="cond-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Muat Ulang" }));
    await waitFor(() => expect(discard).toHaveBeenCalledOnce());
});

it("disables Periksa Data during refetch and shows a refetch failure", async () => {
    let finish: (value: { isError: boolean }) => void = () => undefined;
    const refetch = vi.fn(() => new Promise<{ isError: boolean }>((resolve) => { finish = resolve; }));
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseCondition.mockReturnValue(uncertain);
    mocks.has.mockReturnValue(true);
    render(<ConditionDetailScreen slug="cond-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    const check = screen.getByRole("button", { name: "Periksa Data" });
    fireEvent.click(check);
    expect((check as HTMLButtonElement).disabled).toBe(true);
    expect(refetch).toHaveBeenCalledOnce();
    await act(async () => finish({ isError: true }));
    expect(await screen.findByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy();
    expect((check as HTMLButtonElement).disabled).toBe(false);
});

it.each(["close", "resend"])("clears the check error after %s", async (action) => {
    const refetch = vi.fn().mockResolvedValue({ isError: true });
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseCondition.mockReturnValue({ ...uncertain, resend: vi.fn().mockResolvedValue({ sent: true }) });
    mocks.has.mockReturnValue(true);
    render(<ConditionDetailScreen slug="cond-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await screen.findByText("Data terbaru gagal dimuat. Coba lagi.");
    if (action === "close") {
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        const dialog = await screen.findByRole("dialog", { name: "Tutup tanpa memastikan status?" });
        fireEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    } else fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
    await waitFor(() => expect(screen.queryByText("Data terbaru gagal dimuat. Coba lagi.")).toBeNull());
});

it("keeps the document and check error after a failed refetch retains data", async () => {
    const refetch = vi.fn().mockResolvedValue({ isError: true });
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch });
    mocks.useActionReverseCondition.mockReturnValue({ ...uncertain, error: null });
    mocks.has.mockReturnValue(true);
    const view = render(<ConditionDetailScreen slug="cond-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Balik Dokumen" }));
    fireEvent.click(screen.getByRole("button", { name: "Periksa Data" }));
    await screen.findByText("Data terbaru gagal dimuat. Coba lagi.");
    mocks.useConditionDetail.mockReturnValue({ data: { document }, refetch, isError: true });
    view.rerender(<ConditionDetailScreen slug="cond-1" />);
    await waitFor(() => expect(screen.getByText("Data terbaru gagal dimuat. Coba lagi.")).toBeTruthy());
    expect(screen.getByText("IRR-1", { selector: "h1" })).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
});
