// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import type { PermissionKey } from "@/shared/permissions";

const submitMock = vi.fn();
const detailMock = vi.fn();
const settingsMock = vi.fn();
const held = vi.hoisted(() => ({ keys: new Set<string>() }));

vi.mock("@/features/purchase/po/po.service", () => ({
    submitPurchaseOrder: (...args: unknown[]) => submitMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
    getPurchaseSettings: (...args: unknown[]) => settingsMock(...args),
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: PermissionKey) => held.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: PermissionKey[]) => keys.some(has), hasAll: (keys: PermissionKey[]) => keys.every(has) }) };
});
vi.mock("jotai", async () => {
    const actual = await vi.importActual<typeof import("jotai")>("jotai");
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { SubmitDialog } from "@/features/purchase/po/components/actions/submit-dialog";
import { buildPurchaseOrder } from "../fixtures";

const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>{children}</QueryClientProvider>
);

const draft = (patch: Record<string, unknown> = {}) => ({
    ...buildPurchaseOrder({ items: [{ rmSlug: "rm-a", qty: 10, price: 5 }] }),
    destination_warehouse: { slug: "wh-rm", name: "Gudang RM" },
    completeness_missing: [],
    ...patch,
});

function renderDialog(po = draft()) {
    detailMock.mockResolvedValue(po);
    return render(<SubmitDialog open onOpenChange={vi.fn()} po={po} />, { wrapper });
}

beforeEach(() => {
    submitMock.mockReset();
    detailMock.mockReset();
    settingsMock.mockReset();
    held.keys = new Set(["purchase:po:local:order", "purchase:po:local:publish"]);
    settingsMock.mockResolvedValue({ po_approval_enabled: false });
});

describe("SubmitDialog checklist (AC10)", () => {
    test("shows each base row and disables 'Terbitkan PO' while an item is missing", async () => {
        renderDialog(draft({ completeness_missing: ["expected_delivery_date", "vat"] }));
        const publish = await screen.findByRole("button", { name: "Terbitkan PO" });
        expect(publish.hasAttribute("disabled")).toBe(true);
        for (const label of ["Supplier dan item", "Gudang tujuan", "Tanggal kirim", "Termin pembayaran", "Biaya tambahan", "PPN"]) {
            expect(screen.getByText(label)).toBeDefined();
        }
        expect(screen.getByTestId("checklist-Tanggal kirim").getAttribute("data-done")).toBe("false");
        expect(screen.getByTestId("checklist-PPN").getAttribute("data-done")).toBe("false");
        expect(screen.getByTestId("checklist-Gudang tujuan").getAttribute("data-done")).toBe("true");
    });

    test("a complete PO enables the button", async () => {
        renderDialog();
        await waitFor(() => expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(false));
    });

    test("the checklist is UX only: a null completeness_missing leaves the server gate to decide", async () => {
        renderDialog(draft({ completeness_missing: null }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Terbitkan PO" }).hasAttribute("disabled")).toBe(false));
    });
});

describe("SubmitDialog flag and publish gating (AC22)", () => {
    test("flag on: 'Ajukan Approval', and the publish key is not needed", async () => {
        settingsMock.mockResolvedValue({ po_approval_enabled: true });
        held.keys = new Set(["purchase:po:local:order"]);
        renderDialog();
        expect(await screen.findByRole("button", { name: "Ajukan approval" })).toBeDefined();
        expect(screen.queryByText("Anda tidak punya akses menerbitkan PO")).toBeNull();
    });

    test("flag off with the publish key: 'Terbitkan PO' and the note about 'Ubah PO'", async () => {
        renderDialog();
        expect(await screen.findByRole("button", { name: "Terbitkan PO" })).toBeDefined();
        expect(screen.getByText(/hanya dapat diubah oleh pengguna dengan akses "Ubah PO"/)).toBeDefined();
    });

    test("flag off without the publish key: the button is hidden and a note says why", async () => {
        held.keys = new Set(["purchase:po:local:order"]);
        renderDialog();
        expect(await screen.findByText("Anda tidak punya akses menerbitkan PO")).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
    });

    test("publishing sends the idempotency key and the version", async () => {
        submitMock.mockResolvedValue({ slug: "po-new" });
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        await waitFor(() => expect(submitMock).toHaveBeenCalledWith("po-new", { expected_version: 1, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) }));
    });
});

// FS10, AC18: the key lives per dialog open and per payload, read from the service calls (s3-F3).
describe("SubmitDialog idempotency key lifecycle", () => {
    const keyOf = (call: number) => (submitMock.mock.calls[call] as [string, { idempotency_key: string }])[1].idempotency_key;
    const publish = async () => fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));

    test("a network-error retry of the same payload sends the same key", async () => {
        submitMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ slug: "po-new" });
        renderDialog();
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).toBe(keyOf(0));
    });

    test("a version change sends a new key", async () => {
        submitMock.mockRejectedValue(new Error("network"));
        const po = draft();
        const view = renderDialog(po);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        view.rerender(<SubmitDialog open onOpenChange={vi.fn()} po={{ ...po, version: 2 }} />);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
        expect(submitMock.mock.calls[1]?.[1]).toMatchObject({ expected_version: 2 });
    });

    test("a success renews the key", async () => {
        submitMock.mockResolvedValue({ slug: "po-new" });
        renderDialog();
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });

    test("closing and reopening the dialog sends a new key", async () => {
        submitMock.mockRejectedValue(new Error("network"));
        const po = draft();
        const view = renderDialog(po);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
        view.rerender(<SubmitDialog open={false} onOpenChange={vi.fn()} po={po} />);
        view.rerender(<SubmitDialog open onOpenChange={vi.fn()} po={po} />);
        await publish();
        await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2));
        expect(keyOf(1)).not.toBe(keyOf(0));
    });
});

describe("SubmitDialog needs the server mode (s2-F4)", () => {
    test("while the settings load the fallback shows but submit is blocked", async () => {
        settingsMock.mockReturnValue(new Promise(() => undefined));
        renderDialog();
        const button = await screen.findByRole("button", { name: "Memuat pengaturan..." });
        expect(button.hasAttribute("disabled")).toBe(true);
        expect(submitMock).not.toHaveBeenCalled();
    });

    test("a settings error blocks submit, shows a message, and retry reads the mode", async () => {
        settingsMock.mockRejectedValueOnce(new Error("down"));
        renderDialog();
        expect((await screen.findByRole("alert")).textContent).toContain("Pengaturan PO gagal dimuat");
        expect(screen.queryByRole("button", { name: "Ajukan approval" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Terbitkan PO" })).toBeNull();
        settingsMock.mockResolvedValue({ po_approval_enabled: false });
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        expect(await screen.findByRole("button", { name: "Terbitkan PO" })).toBeDefined();
    });
});

describe("SubmitDialog server gate (BR5)", () => {
    test("a 422 PO_INCOMPLETE replaces the checklist with the server's missing list", async () => {
        submitMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: ["charges"] } }));
        renderDialog();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        expect(await screen.findByText("Tambah biaya atau aktifkan Tanpa biaya tambahan")).toBeDefined();
        expect(screen.getByTestId("checklist-Biaya tambahan").getAttribute("data-done")).toBe("false");
    });

    test("a 422 PO_INCOMPLETE refetches the detail so the editor opens with the server's missing keys (s1-F3)", async () => {
        submitMock.mockRejectedValue(new ApiClientError(422, "PO belum lengkap", { code: "PO_INCOMPLETE", details: { missing: ["items[poi-rm-a].manual_reason"] } }));
        renderDialog();
        detailMock.mockClear();
        fireEvent.click(await screen.findByRole("button", { name: "Terbitkan PO" }));
        await screen.findByText("Alasan qty beda WO wajib diisi");
        await waitFor(() => expect(detailMock).toHaveBeenCalledWith("po-new"));
    });
});
