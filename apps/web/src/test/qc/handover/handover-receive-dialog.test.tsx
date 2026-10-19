/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/handover/handover.service", () => ({ receive: vi.fn() }));
// Without user:read the officer choices are the approval actors; no user list request.
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => false }) }));

import { ApiClientError } from "@/lib/api";
import * as handoverService from "@/features/qc/handover/handover.service";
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
});

describe("HandoverReceiveDialog", () => {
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
});
