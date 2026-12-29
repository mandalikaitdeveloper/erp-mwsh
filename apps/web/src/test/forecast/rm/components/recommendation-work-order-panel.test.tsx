// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
let granted = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => granted.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});

import { ApiClientError, apiFetch } from "@/lib/api";
import { getDefaultStore } from "jotai";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";
import { RecommendationWorkOrderPanel } from "@/features/forecast/rm/components/recommendation-work-order-panel";

const apiFetchMock = vi.mocked(apiFetch);
const wrapper = ({ children }: { children: ReactNode }) =>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;

const ITEM = "0f6a5c2e-8b1d-4c3a-9e7f-1a2b3c4d5e6f";
const correction = { quantity: 100, reason: "Buffer", version: 2, updated_by: null, updated_at: null };
const panel = (
    <RecommendationWorkOrderPanel
        scope="IMPORT" itemId={ITEM} sku="RM-A" month={8} year={2026}
        workOrder={{ id: 7, version: 3, status: "DRAFT", quantity: 120 }} correction={correction} uom="KG"
    />
);

beforeEach(() => { apiFetchMock.mockReset(); granted = new Set([PERMISSIONS.purchase.importCandidateCorrection]); });

describe("RecommendationWorkOrderPanel correction form", () => {
    test("shows 1.234 as a field error and sends nothing", async () => {
        render(panel, { wrapper });
        fireEvent.change(screen.getByLabelText(/Kuantitas koreksi/), { target: { value: "1.234" } });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        expect(await screen.findByText("Maksimal 2 angka desimal")).toBeTruthy();
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    test("maps a 400 detail onto the quantity field and not onto a toast", async () => {
        getDefaultStore().set(errorAtom, { message: "" });
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { details: [{ path: "quantity", message: "Kuantitas ditolak server" }] }));
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        expect(await screen.findByText("Kuantitas ditolak server")).toBeTruthy();
        expect(getDefaultStore().get(errorAtom).message).toBe("");
    });

    test("AC20: a 409 WORK_ORDER_LINKED_TO_PO names the PO number and the way out", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "konflik", { code: "WORK_ORDER_LINKED_TO_PO", details: { po_numbers: ["PO-0012"] } }));
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message)
            .toBe("WO terhubung ke PO PO-0012. Minta koreksi PO atau batalkan sisa PO terlebih dahulu"));
    });

    test("keeps the 409 text in the error toast", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "konflik"));
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Data berubah oleh proses lain. Muat ulang Rekomendasi lalu coba lagi"));
    });
});

// T91 (BR27, FD05, R37): a legacy unit that finished after the screen loaded answers 409 RECOMMENDATION_LEGACY_CLOSED.
describe("RecommendationWorkOrderPanel answers 409 RECOMMENDATION_LEGACY_CLOSED (T91)", () => {
    const TEXT = "Unit lama sudah selesai. Tidak ada aksi lagi.";
    const closed = () => new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" });

    test("approve shows the text and sends one approve request", async () => {
        getDefaultStore().set(errorAtom, { message: "" });
        granted = new Set([PERMISSIONS.purchase.importCandidateApprove]);
        apiFetchMock.mockRejectedValueOnce(closed());
        render(panel, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: /Setujui WO/ }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe(TEXT));
        expect(apiFetchMock.mock.calls.map(([path]) => path)).toEqual([`/forecast/rm/workorder/${ITEM}/approve`]);
    });

    test("a correction save shows the text and sends one save request", async () => {
        getDefaultStore().set(errorAtom, { message: "" });
        apiFetchMock.mockRejectedValueOnce(closed());
        render(panel, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe(TEXT));
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
    });

    test("a correction delete shows the text and sends one delete request", async () => {
        getDefaultStore().set(errorAtom, { message: "" });
        apiFetchMock.mockRejectedValueOnce(closed());
        render(panel, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: /Hapus koreksi/ }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe(TEXT));
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
    });

    test("a 409 with another code keeps the generic conflict text", async () => {
        getDefaultStore().set(errorAtom, { message: "" });
        granted = new Set([PERMISSIONS.purchase.importCandidateApprove]);
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "konflik", { code: "RECOMMENDATION_FLOW_UNIT" }));
        render(panel, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: /Setujui WO/ }));

        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toBe("Data berubah oleh proses lain. Muat ulang Rekomendasi lalu coba lagi"));
    });
});

describe("RecommendationWorkOrderPanel delete confirmation", () => {
    test("opens a ConfirmDialog with the SKU, the period, and the current quantity", () => {
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Hapus koreksi/ }));
        const dialog = screen.getByRole("dialog");
        expect(dialog.textContent).toContain("RM-A");
        expect(dialog.textContent).toContain("8/2026");
        expect(dialog.textContent).toContain("100 KG");
    });

    test("Hapus calls the delete action with the correction version", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" });
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Hapus koreksi/ }));
        fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            `/forecast/rm/workorder/${ITEM}/correction`,
            expect.objectContaining({ method: "DELETE", json: { month: 8, year: 2026, expected_version: 2 } }),
        ));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    });

    test("Batal closes the dialog and calls nothing", async () => {
        render(panel, { wrapper });
        fireEvent.click(screen.getByRole("button", { name: /Hapus koreksi/ }));
        fireEvent.click(screen.getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(apiFetchMock).not.toHaveBeenCalled();
    });
});
