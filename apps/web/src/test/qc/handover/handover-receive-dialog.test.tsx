/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/handover/handover.service", () => ({ receive: vi.fn() }));
vi.mock("@/features/user/user.service", () => ({ list: vi.fn() }));
// Without user:read the officer choices are the approval actors; no user list request.
const permission = vi.hoisted(() => ({ userRead: false }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => key === "user:read" && permission.userRead }) }));

import { ApiClientError } from "@/lib/api";
import * as handoverService from "@/features/qc/handover/handover.service";
import * as userService from "@/features/user/user.service";
import { ResponseQCHandoverSchema } from "@erp/shared/qc/handover/handover.schema";
import { HandoverReceiveDialog } from "@/features/qc/handover/components/handover-receive-dialog";
import { wireHandover } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";

// The Radix checkbox measures its size; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
// The officer list (cmdk) scrolls the active option into view; jsdom has no scrollIntoView.
Element.prototype.scrollIntoView = vi.fn();

afterEach(() => {
    vi.clearAllMocks();
    permission.userRead = false;
});

describe("HandoverReceiveDialog", () => {
    it("README handover-to-fg AC9: an FG handover names the FG warehouse and the paired FG of each lot", () => {
        const base = ResponseQCHandoverSchema.parse({ ...wireHandover, status: "APPROVED", pending_stage: null });
        const handover = {
            ...base,
            destination_kind: "FG" as const,
            items: (base.items ?? []).map((item) => ({ ...item, fg: { code: "KTL-GOR", name: "Kertas Tester Landscape Gorgeous" } })),
        };
        const { wrapper } = setupQueryClient();
        render(<HandoverReceiveDialog open onOpenChange={vi.fn()} handover={handover} />, { wrapper });

        expect(screen.getByText("Terima di Gudang FG")).toBeTruthy();
        expect(screen.getByText(/menjadi stok FG pasangannya 1:1/)).toBeTruthy();
        expect(screen.getByText("→ FG KTL-GOR · Kertas Tester Landscape Gorgeous")).toBeTruthy();
    });

    it("drops the confirmation error once the officer ticks the box", async () => {
        const handover = ResponseQCHandoverSchema.parse({ ...wireHandover, status: "APPROVED", pending_stage: null });
        const { wrapper } = setupQueryClient();
        render(<HandoverReceiveDialog open onOpenChange={vi.fn()} handover={handover} />, { wrapper });

        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Terima" }));
        await screen.findByText(/Konfirmasi jumlah dan identitas/);

        fireEvent.click(screen.getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Terima" }));

        await waitFor(() => expect(screen.queryByText(/Konfirmasi jumlah dan identitas/)).toBeNull());
    });

    it("clears the physical confirmation when a 409 reload brings a new revision", async () => {
        const officer = "aaaaaaaa-0000-4000-8000-000000000002";
        const approvals = [{
            slug: "apv-rm-2", revision: 2, stage: "RM", decision: "APPROVED", reason: null,
            actor: { id: officer, email: "gudang@example.com", name: "Petugas Gudang" }, created_at: "2026-10-18T11:00:00.000Z", effective: true,
        }];
        const approved = { ...wireHandover, status: "APPROVED", pending_stage: null, approvals };
        vi.mocked(handoverService.receive).mockRejectedValueOnce(new ApiClientError(409, "Dokumen sudah berubah. Muat ulang."));
        const { wrapper } = setupQueryClient();
        const view = render(<HandoverReceiveDialog open onOpenChange={vi.fn()} handover={ResponseQCHandoverSchema.parse(approved)} />, { wrapper });

        fireEvent.click(screen.getByRole("combobox"));
        fireEvent.click(await screen.findByRole("option", { name: /Petugas Gudang/ }));
        fireEvent.click(screen.getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Terima" }));
        await screen.findByText("Dokumen sudah berubah. Muat ulang.");
        expect(handoverService.receive).toHaveBeenCalledTimes(1);
        expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("true");

        // The 409 reloads the document: QC revised the quantity, so the officer must check the goods again.
        const revised = { ...approved, version: 6, revision: 3, items: [{ ...wireHandover.items[0], qty: 35 }] };
        view.rerender(<HandoverReceiveDialog open onOpenChange={vi.fn()} handover={ResponseQCHandoverSchema.parse(revised)} />);

        expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe("false");
        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Terima" }));
        await screen.findByText(/Konfirmasi jumlah dan identitas/);
        expect(handoverService.receive).toHaveBeenCalledTimes(1);
    });

    it("finds and receives with an officer account that is not on the first page of accounts", async () => {
        permission.userRead = true;
        const account = (id: string, first: string, email: string) => ({
            id, email, status: "ACTIVE" as const, is_restricted: false,
            role: { id: "99999999-9999-4999-8999-999999999999", slug: "gudang", name: "Gudang", is_system: false },
            profile: { first_name: first, last_name: null, photo: null, phone: null, whatsapp: null },
            created_at: new Date(), updated_at: new Date(),
            can_act_as: false, has_act_as_grant: null,
        });
        // The claim is "an officer outside the first page is found by a search", not "100 options render":
        // a short first page with total 101 proves it. 100 jsdom options cost about 1 s per role query and
        // timed out under full-suite load (follow-up 2026-11-02).
        const firstPage = Array.from({ length: 3 }, (_, index) =>
            account(`00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, `Akun ${index + 1}`, `akun${index + 1}@example.com`));
        const officer = account("00000000-0000-4000-8000-000000000101", "Zed", "zed@example.com");
        vi.mocked(userService.list).mockImplementation(async (query) => (query?.search === "zed"
            ? { items: [officer], total: 1, page: 1, take: 100, query: {} }
            : { items: firstPage, total: 101, page: 1, take: 100, query: {} }));
        const received = ResponseQCHandoverSchema.parse({ ...wireHandover, status: "RECEIVED", pending_stage: null, version: 5 });
        vi.mocked(handoverService.receive).mockResolvedValueOnce(received);
        const handover = ResponseQCHandoverSchema.parse({ ...wireHandover, status: "APPROVED", pending_stage: null });
        const { wrapper } = setupQueryClient();
        render(<HandoverReceiveDialog open onOpenChange={vi.fn()} handover={handover} />, { wrapper });

        await waitFor(() => expect(screen.getByRole("combobox").hasAttribute("disabled")).toBe(false));
        fireEvent.click(screen.getByRole("combobox"));
        await screen.findByRole("option", { name: /Akun 3/ });
        expect(screen.queryByRole("option", { name: /Zed/ })).toBeNull();
        fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "zed" } });
        await waitFor(() => expect(screen.queryAllByRole("option")).toHaveLength(1));
        fireEvent.click(screen.getByRole("option", { name: /Zed/ }));
        expect(userService.list).toHaveBeenLastCalledWith({ status: "ACTIVE", search: "zed", take: 100 });
        // The search is cleared when the list closes; the chosen officer stays on the trigger.
        await waitFor(() => expect(userService.list).toHaveBeenLastCalledWith({ status: "ACTIVE", take: 100 }), { timeout: 2000 });
        expect(screen.getByRole("combobox").textContent).toContain("Zed");

        fireEvent.click(screen.getByRole("checkbox"));
        fireEvent.click(screen.getByRole("button", { name: "Konfirmasi Terima" }));

        await waitFor(() => expect(handoverService.receive).toHaveBeenCalledTimes(1));
        expect(vi.mocked(handoverService.receive).mock.calls[0]?.[1]).toMatchObject({ surrendered_by_user_slug: officer.id });
    });
});
