/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import { DisposalEditScreen } from "@/features/warehouse/item-stock/disposal/components/disposal-edit-screen";
import { disposalDocument } from "./disposal-fixtures";

const hooks = vi.hoisted(() => ({ detail: vi.fn(), changes: vi.fn(), options: vi.fn(), navigate: vi.fn() }));
vi.mock("@/features/warehouse/item-stock/disposal/use.disposal", () => ({ useDisposalDetail: hooks.detail, useActionDisposalChanges: hooks.changes, useDisposalItemOptions: hooks.options }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<object>()), Link: (await import("../card/link-mock")).MockLink, useNavigate: () => hooks.navigate }));

const update = vi.fn();
const show = (overrides: Record<string, unknown> = {}) => hooks.detail.mockReturnValue({ isLoading: false, data: { document: disposalDocument(overrides) }, refetch: vi.fn() });
const mount = (store = createStore()) => ({ store, ...render(<Provider store={store}><DisposalEditScreen slug="dsp-1" /></Provider>) });

beforeEach(() => {
    vi.setSystemTime(new Date("2026-12-05T05:00:00Z"));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => undefined;
    update.mockResolvedValue({ document: disposalDocument(), replayed: false });
    hooks.changes.mockReturnValue({ update: { mutateAsync: update, isPending: false }, cancel: {}, approve: {} });
    hooks.options.mockReturnValue({ data: [], isLoading: false, isError: false });
    show();
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it("loads the document, keeps the Gudang read only, and shows Sisa of the line with its own reservation (AC135)", () => {
    mount();
    expect(screen.getByRole("heading", { name: "Ubah PMS-202612-00001" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /^Gudang/ }).hasAttribute("disabled")).toBe(true);
    expect((screen.getByLabelText("Jumlah GOR-30") as HTMLInputElement).value).toBe("4");
    expect(screen.getByText("Sisa: 5")).toBeTruthy();
    expect((screen.getByLabelText(/Alasan/) as HTMLInputElement).value).toBe("Rusak");
});

it("saves with the loaded version, shows the toast, and opens the document", async () => {
    const { store } = mount();
    fireEvent.change(screen.getByLabelText("Jumlah GOR-30"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ expected_version: 3, occurred_on: "2026-12-01", reason: "Rusak", lines: [{ item_id: "item-1", qty: 5 }] }));
    await waitFor(() => expect(store.get(notificationAtom).message).toBe("Pemusnahan disimpan, menunggu persetujuan"));
    expect(hooks.navigate).toHaveBeenCalledWith({ to: "/warehouse/item-stock/fg/disposal/$slug", params: { slug: "dsp-1" } });
});

it("shows a stale version in the form and keeps the page", async () => {
    update.mockRejectedValue(new ApiClientError(409, "x", { code: "STALE_VERSION" }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Dokumen berubah. Muat ulang.")).toBeTruthy();
    expect(hooks.navigate).not.toHaveBeenCalled();
});

it("refuses to edit an approved or cancelled document", () => {
    show({ status: "APPROVED", approved_by: "Direktur", approved_at: "2026-12-02T03:00:00Z" });
    mount();
    expect(screen.getByText("Pemusnahan ini tidak bisa diubah karena tidak lagi menunggu persetujuan.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    expect(screen.getByRole("link", { name: "Kembali ke dokumen" })).toBeTruthy();
});

it("shows the load failure with a retry", () => {
    const refetch = vi.fn();
    hooks.detail.mockReturnValue({ isLoading: false, data: undefined, refetch });
    mount();
    expect(screen.getByText("Pemusnahan gagal dimuat. Coba lagi.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba Lagi" }));
    expect(refetch).toHaveBeenCalledOnce();
});
