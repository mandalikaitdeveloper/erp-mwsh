/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
import { getDefaultStore } from "jotai";
import { currentUserAtom } from "@/features/auth/auth.store";
import { testUser } from "../purchase/tracking/render-with-store";

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, Link: ({ children }: { children: ReactNode }) => <span>{children}</span>, useNavigate: () => vi.fn() };
});
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }) }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "aaaaaaaa-0000-4000-8000-000000000009", email: "kepala.qc@example.com" } }) }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ detail: vi.fn(), count: vi.fn() }));
vi.mock("@/features/qc/issue/issue.service", () => ({ detail: vi.fn(), settle: vi.fn() }));
vi.mock("@/features/qc/handover/handover.service", () => ({ detail: vi.fn(), printData: vi.fn(), approveQc: vi.fn() }));

import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as issueService from "@/features/qc/issue/issue.service";
import * as handoverService from "@/features/qc/handover/handover.service";
import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { IssueDetailPage } from "@/features/qc/issue/components/issue-detail";
import { HandoverDetailPage } from "@/features/qc/handover/components/handover-detail";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { ResponseQCHandoverPrintDataSchema, ResponseQCHandoverSchema, type ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { wireHandover, wireHandoverPrintData, wireIncoming, wireIssue } from "./qc.fixtures";
import { setupQueryClient } from "./qc.render";

// The Radix checkbox measures its size; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

afterEach(() => {
    vi.clearAllMocks();
});

// The mutation stays pending until the test resolves it.
function pending<T>() {
    let resolve: (value: T) => void = () => undefined;
    const promise = new Promise<T>((done) => { resolve = done; });
    return { promise, resolve: (value: T) => resolve(value) };
}

// A destructive dialog has the alertdialog role.
const openDialog = () => screen.queryByRole("dialog") ?? screen.getByRole("alertdialog");
const dialogTitle = () => within(openDialog()).getByRole("heading").textContent;

const wireLot = (slug: string, counted: boolean) => ({
    slug,
    lot_code: slug.toUpperCase(),
    version: 2,
    supplier_batch: null,
    receipt_item_slug: `rcp-item-${slug}`,
    received_qty: 50,
    accepted_qty: 50,
    counted_at: counted ? "2026-10-17T11:00:00.000Z" : null,
    good_qty: 0,
    hold_qty: 50,
    reject_qty: 0,
    allocated_good_qty: 0,
    free_good_qty: 0,
    permanent_issue_qty: 0,
    outstanding_loan_qty: 0,
    handed_over_qty: 0,
    counts: [],
    decisions: [],
    corrections: [],
});

const wireItem = (slug: string, lot: ReturnType<typeof wireLot>) => ({
    slug,
    po_item_slug: `po-${slug}`,
    rm: { slug: `rm-${slug}`, code: slug.toUpperCase(), name: `Bahan ${slug}`, uom: "KG" },
    sj_qty: 50,
    allocated_qty: 50,
    received_qty: 50,
    accepted_qty: 50,
    difference_qty: 0,
    lots: [lot],
});

describe("IncomingDetailPage dialog session", () => {
    beforeEach(() => getDefaultStore().set(currentUserAtom, testUser(["qc:incoming:read"])));
    afterEach(() => getDefaultStore().set(currentUserAtom, null));
    // lot-1 is counted, so Keputusan Kualitas is open to the officer; lot-2 still waits for its count.
    const incoming: ResponseQCIncomingDTO = ResponseQCIncomingSchema.parse({
        ...wireIncoming,
        items: [wireItem("item-1", wireLot("lot-1", true)), wireItem("item-2", wireLot("lot-2", false))],
        timeline: [],
        attachments: [],
    });

    it("keeps Keputusan Kualitas open when a count from a closed Hitung Kuantitas completes", async () => {
        vi.mocked(incomingService.detail).mockResolvedValue(incoming);
        const count = pending<ResponseQCIncomingDTO>();
        vi.mocked(incomingService.count).mockReturnValueOnce(count.promise);
        const { wrapper } = setupQueryClient();
        render(<IncomingDetailPage slug="inc-1" />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Hitung Kuantitas" }));
        fireEvent.click(within(openDialog()).getByRole("radio", { name: "Sesuai SJ" }));
        fireEvent.click(within(openDialog()).getByRole("button", { name: "Simpan Hitung" }));
        await waitFor(() => expect(incomingService.count).toHaveBeenCalledTimes(1));

        fireEvent.click(within(openDialog()).getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Keputusan Kualitas" }));
        expect(dialogTitle()).toBe("Keputusan Kualitas");

        await act(async () => count.resolve(incoming));
        expect(dialogTitle()).toBe("Keputusan Kualitas");
    });

    it("reloads after a recount conflict and sends only the lot that remains uncounted on retry", async () => {
        const first = ResponseQCIncomingSchema.parse({
            ...wireIncoming,
            items: [wireItem("item-1", wireLot("lot-1", false)), wireItem("item-2", wireLot("lot-2", false))],
            timeline: [], attachments: [],
        });
        const refreshed = ResponseQCIncomingSchema.parse({
            ...wireIncoming,
            items: [wireItem("item-1", wireLot("lot-1", true)), wireItem("item-2", wireLot("lot-2", false))],
            timeline: [], attachments: [],
        });
        vi.mocked(incomingService.detail).mockResolvedValueOnce(first).mockResolvedValueOnce(refreshed);
        vi.mocked(incomingService.count)
            .mockRejectedValueOnce(new ApiClientError(409, "Lot ini sudah dihitung. Gunakan Koreksi pada riwayat lot."))
            .mockResolvedValueOnce(refreshed);
        const { wrapper } = setupQueryClient();
        render(<IncomingDetailPage slug="inc-1" />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Hitung Kuantitas" }));
        const dialog = within(openDialog());
        const initialChoices = dialog.getAllByRole("radio", { name: "Sesuai SJ" });
        fireEvent.click(initialChoices[0]!);
        fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
        await waitFor(() => expect(incomingService.count).toHaveBeenCalledTimes(1));
        expect(await dialog.findByText("Lot ini sudah dihitung. Gunakan Koreksi pada riwayat lot.")).toBeDefined();
        await waitFor(() => expect(dialog.queryByRole("group", { name: /LOT-1/ })).toBeNull());

        const remaining = dialog.getByRole("radio", { name: "Sesuai SJ" });
        fireEvent.click(remaining);
        fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
        await waitFor(() => expect(incomingService.count).toHaveBeenCalledTimes(2));
        expect(vi.mocked(incomingService.count).mock.calls[1]?.[1].count_items).toEqual([
            { lot_slug: "lot-2", expected_lot_version: 2, matches_sj: true },
        ]);
    });
});

describe("IssueDetailPage dialog session", () => {
    const issue: ResponseQCIssueDTO = ResponseQCIssueSchema.parse({ ...wireIssue, timeline: [], attachments: [] });

    it("keeps the reverse dialog open when a settlement from a closed settlement dialog completes", async () => {
        vi.mocked(issueService.detail).mockResolvedValue(issue);
        const settle = pending<ResponseQCIssueDTO>();
        vi.mocked(issueService.settle).mockReturnValueOnce(settle.promise);
        const { wrapper } = setupQueryClient();
        render(<IssueDetailPage slug="iss-1" />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Selesaikan Pinjaman" }));
        expect(dialogTitle()).toBe("Selesaikan Pinjaman");
        fireEvent.change(within(openDialog()).getByRole("spinbutton"), { target: { value: "5" } });
        fireEvent.change(within(openDialog()).getByRole("textbox"), { target: { value: "Habis dipakai uji lab" } });
        fireEvent.click(within(openDialog()).getByRole("button", { name: "Selesaikan" }));
        await waitFor(() => expect(issueService.settle).toHaveBeenCalledTimes(1));

        fireEvent.click(within(openDialog()).getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Balik Pengeluaran" }));
        expect(dialogTitle()).toBe("Balik Pengeluaran");

        await act(async () => settle.resolve(issue));
        expect(dialogTitle()).toBe("Balik Pengeluaran");
    });
});

describe("HandoverDetailPage dialog session", () => {
    const handover: ResponseQCHandoverDTO = ResponseQCHandoverSchema.parse({ ...wireHandover, timeline: [], attachments: [], approvals: [] });

    it("keeps the reject dialog open when an approval from a closed approval dialog completes", async () => {
        vi.mocked(handoverService.detail).mockResolvedValue(handover);
        // The approval refreshes the print data too; the mutation settles only after that refresh.
        vi.mocked(handoverService.printData).mockResolvedValue(ResponseQCHandoverPrintDataSchema.parse(wireHandoverPrintData));
        const approve = pending<ResponseQCHandoverDTO>();
        vi.mocked(handoverService.approveQc).mockReturnValueOnce(approve.promise);
        const { wrapper } = setupQueryClient();
        render(<HandoverDetailPage slug="hdo-1" />, { wrapper });

        fireEvent.click(await screen.findByRole("button", { name: "Setujui (Kepala QC)" }));
        expect(dialogTitle()).toBe("Setujui sebagai Kepala QC");
        fireEvent.click(within(openDialog()).getByRole("button", { name: "Setujui" }));
        await waitFor(() => expect(handoverService.approveQc).toHaveBeenCalledTimes(1));

        fireEvent.click(within(openDialog()).getByRole("button", { name: "Batal" }));
        fireEvent.click(screen.getByRole("button", { name: "Tolak" }));
        expect(dialogTitle()).toBe("Tolak Penyerahan (Kepala QC)");

        await act(async () => approve.resolve(handover));
        expect(dialogTitle()).toBe("Tolak Penyerahan (Kepala QC)");
    });
});
