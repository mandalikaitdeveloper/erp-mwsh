/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/handover/handover.service", () => ({ receive: vi.fn() }));
// Without user:read the officer choices are the approval actors; no user list request.
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => false }) }));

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
});
