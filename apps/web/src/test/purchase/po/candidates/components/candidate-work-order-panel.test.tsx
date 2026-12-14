/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { getDefaultStore } from "jotai";
import { itemIdOf } from "../item-fixtures";

const ITEM_ID = itemIdOf("rm-a");

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});
let grantedPermissions = new Set<string>();
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({ has: (permission: string) => grantedPermissions.has(permission) }),
}));

import { apiFetch, ApiClientError } from "@/lib/api";
import { CandidateWorkOrderPanel } from "@/features/purchase/po/candidates/components/candidate-work-order-panel";
import { errorAtom } from "@/shared/store";
import { PERMISSIONS } from "@/shared/permissions";

const apiFetchMock = vi.mocked(apiFetch);
function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}
const draft = { id: 7, version: 1, status: "DRAFT" as const, quantity: 120 };
const renderPanel = (props: Partial<Parameters<typeof CandidateWorkOrderPanel>[0]> = {}) => render(
    <CandidateWorkOrderPanel scope="LOCAL" itemId={ITEM_ID} month={8} year={2026} workOrder={draft} correction={null} uom="KG" {...props} />,
    { wrapper },
);

beforeEach(() => {
    apiFetchMock.mockReset();
    grantedPermissions = new Set();
    getDefaultStore().set(errorAtom, { message: "" });
});

describe("CandidateWorkOrderPanel", () => {
    test("shows the estimated price from the preferred supplier next to the Work Order quantity", () => {
        renderPanel({ estimate: { unit_price: 1500, currency: "IDR", supplier_name: "Supplier A", rate: null, lockStatus: null } });
        expect(screen.getByText("Estimasi Harga")).toBeDefined();
        expect(screen.getByText("Rp180.000")).toBeDefined();
        expect(screen.getByText(/Supplier A · Rp1\.500\/KG/)).toBeDefined();
    });

    test("foreign supplier estimate shows the original currency and the IDR conversion", () => {
        renderPanel({ workOrder: { ...draft, quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: { rate: 16000, source: "live", fetched_at: new Date("2026-10-11T00:00:00.000Z") }, lockStatus: null } });
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText("≈ Rp400.000")).toBeDefined();
        expect(screen.getByText(/Supplier USD · \$2,50 USD\/KG \(≈ Rp40\.000\) · kurs live 11\/10\/2026 USD 1 = Rp16\.000/)).toBeDefined();
    });

    test("approved Work Order shows the locked rate and its date", () => {
        renderPanel({ workOrder: { ...draft, status: "APPROVED", quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: { rate: 15000, source: "locked", fetched_at: new Date("2026-10-09T01:00:00.000Z") }, lockStatus: "kurs terkunci 9/10/2026" } });
        expect(screen.getByText("≈ Rp375.000")).toBeDefined();
        expect(screen.getByText(/kurs terkunci 9\/10\/2026 USD 1 = Rp15\.000/)).toBeDefined();
        expect(screen.getByText(/PO memakai kurs kesepakatan yang diisi saat Tambah ke PO/)).toBeDefined();
    });

    test("APPROVED estimate with no rate at all still shows belum terkunci", () => {
        renderPanel({ workOrder: { ...draft, status: "APPROVED", quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: null, lockStatus: "belum terkunci" } });
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText(/Supplier USD · \$2,50 USD\/KG · belum terkunci/)).toBeDefined();
        expect(screen.getByText("Kurs USD belum tersedia")).toBeDefined();
    });

    test("foreign supplier estimate without a rate says the rate is unavailable", () => {
        renderPanel({ workOrder: { ...draft, quantity: 10 }, estimate: { unit_price: 2.5, currency: "USD", supplier_name: "Supplier USD", rate: null, lockStatus: null } });
        expect(screen.getByText("$25,00 USD")).toBeDefined();
        expect(screen.getByText("Kurs USD belum tersedia")).toBeDefined();
        expect(screen.queryByText(/≈ Rp/)).toBeNull();
    });

    test("sub-rupiah unit price is not rounded to Rp0", () => {
        renderPanel({ workOrder: { ...draft, quantity: 150_000 }, uom: "ML", estimate: { unit_price: 0.09, currency: "IDR", supplier_name: "PT Fragrance", rate: null, lockStatus: null } });
        expect(screen.getByText("Rp13.500")).toBeDefined();
        expect(screen.getByText(/PT Fragrance · Rp0,09\/ML/)).toBeDefined();
    });

    test("omits the estimate block when no price is supplied", () => {
        renderPanel();
        expect(screen.queryByText("Estimasi Harga")).toBeNull();
    });

    test("hides Approve and the correction form without the category keys", () => {
        renderPanel();
        expect(screen.getByText("DRAFT")).toBeDefined();
        expect(screen.queryByRole("button", { name: /Setujui WO/ })).toBeNull();
        expect(screen.queryByLabelText(/Kuantitas koreksi/)).toBeNull();
        expect(screen.getByText(/Belum ada usulan koreksi/)).toBeDefined();
    });

    test("approves a DRAFT Work Order through the scoped endpoint with the current version", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.localCandidateApprove]);
        apiFetchMock.mockResolvedValueOnce({ id: 7, version: 2, status: "APPROVED", quantity: 120, approved_by: "a@b.c", approved_at: null });
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /Setujui WO/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            `/purchase/po/candidates/general/local/${ITEM_ID}/work-order/approve`,
            expect.objectContaining({ method: "POST", json: { work_order_id: 7, expected_version: 1, month: 8, year: 2026 } }),
        ));
    });

    test("hides Approve and the whole correction step once the Work Order is APPROVED", () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.localCandidateCorrection]);
        renderPanel({ workOrder: { ...draft, status: "APPROVED", version: 2 }, correction: { quantity: 100, reason: null, version: 1, updated_by: null, updated_at: null } });
        expect(screen.getByText("APPROVED")).toBeDefined();
        expect(screen.queryByRole("button", { name: /Setujui WO/ })).toBeNull();
        expect(screen.queryByText(/Usulan Koreksi/)).toBeNull();
        expect(screen.queryByLabelText(/Kuantitas koreksi/)).toBeNull();
    });

    test("saves a correction with the existing version and surfaces 409 as a reload hint", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.localCandidateCorrection]);
        apiFetchMock.mockResolvedValueOnce({ quantity: 140, reason: "Buffer", version: 2, updated_by: "a@b.c", updated_at: null });
        renderPanel({ correction: { quantity: 100, reason: null, version: 1, updated_by: null, updated_at: null } });
        fireEvent.change(screen.getByLabelText(/Kuantitas koreksi/), { target: { value: "140" } });
        fireEvent.change(screen.getByLabelText(/Catatan/), { target: { value: "Buffer" } });
        fireEvent.click(screen.getByRole("button", { name: /Simpan koreksi/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            `/purchase/po/candidates/general/local/${ITEM_ID}/correction`,
            expect.objectContaining({ method: "PUT", json: { month: 8, year: 2026, quantity: 140, reason: "Buffer", expected_version: 1 } }),
        ));

    });

    test("deletes an existing correction after confirmation and surfaces 409 as a reload hint", async () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.localCandidateCorrection]);
        renderPanel({ correction: { quantity: 100, reason: "Buffer", version: 1, updated_by: null, updated_at: null } });
        fireEvent.click(screen.getByRole("button", { name: /^Hapus koreksi$/ }));
        expect(apiFetchMock).not.toHaveBeenCalled();
        const dialog = await screen.findByRole("dialog");
        expect(dialog.textContent).toMatch(/tidak bisa dibatalkan/i);
        expect(dialog.textContent).toContain("akan dihapus dari Rekomendasi.");
        expect(dialog.textContent).not.toContain("rekomendasi RM");

        apiFetchMock.mockRejectedValueOnce(new ApiClientError(409, "Correction berubah"));
        fireEvent.click(screen.getByRole("button", { name: /^Hapus$/ }));
        await waitFor(() => expect(apiFetchMock).toHaveBeenCalledWith(
            `/purchase/po/candidates/general/local/${ITEM_ID}/correction`,
            expect.objectContaining({ method: "DELETE", json: { month: 8, year: 2026, expected_version: 1 } }),
        ));
        await waitFor(() => expect(getDefaultStore().get(errorAtom).message).toMatch(/Muat ulang Kebutuhan dari WO/));
    });

    test("hides Hapus koreksi when no correction exists and never offers Kosongkan", () => {
        grantedPermissions = new Set([PERMISSIONS.purchase.localCandidateCorrection]);
        renderPanel();
        expect(screen.queryByRole("button", { name: /Hapus koreksi/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /Kosongkan koreksi/ })).toBeNull();
    });
});
