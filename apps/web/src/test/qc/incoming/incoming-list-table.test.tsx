/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a data-to={to}>{children}</a>,
}));

import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingListTable } from "@/features/qc/incoming/components/incoming-list-table";
import { wireIncoming } from "../qc.fixtures";

// ResizeObserver: the table measures its container.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const row = (overrides: Record<string, unknown> = {}) => ResponseQCIncomingSchema.parse({ ...wireIncoming, ...overrides });
const view = (rows: ReturnType<typeof row>[]) => render(<IncomingListTable rows={rows} total={rows.length} page={1} take={25} onPage={vi.fn()} onTake={vi.fn()} />);

describe("IncomingListTable SJ before the receive (AC5)", () => {
    it("AC5: shows - for a missing SJ number and a missing SJ date", () => {
        view([row({ delivery_note_number: null, delivery_note_date: null })]);
        expect(screen.getByText("SJ belum diisi")).toBeTruthy();
    });
});

describe("IncomingListTable destination (AC12)", () => {
    it("shows the QC warehouse and the destination when the incoming holds one", () => {
        view([row()]);
        expect(screen.getByText(/Gudang QC → Gudang RM/)).toBeTruthy();
    });

    it("reads a null destination of an incoming created by an arrival without failing", () => {
        view([row({ destination_warehouse: null })]);
        expect(screen.getByText(/Gudang QC → Per item/)).toBeTruthy();
    });
});

describe("Dalam QC column header of the list (addendum)", () => {
    it("the hold column header reads Dalam QC, not HOLD", () => {
        view([row()]);
        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toContain("Dalam QC");
        expect(headers).not.toContain("HOLD");
    });
});

describe("QA-B: DIRECT wording of the hold column", () => {
    it("QA-B: a DIRECT incoming row with a hold shows Menunggu keputusan QC under the number", () => {
        view([row({ coverage_rule: "DIRECT", summary: { ...wireIncoming.summary, hold_qty: 10 } })]);
        expect(screen.getByText("Menunggu keputusan QC")).toBeTruthy();
    });

    it("QA-B: a COUNT incoming row keeps the plain hold number", () => {
        view([row({ coverage_rule: "COUNT", summary: { ...wireIncoming.summary, hold_qty: 10 } })]);
        expect(screen.queryByText("Menunggu keputusan QC")).toBeNull();
    });
});

const SHIPMENT = { slug: "ship-1", reference: "BL-001", po_slug: "po-1", eta_date: "2026-12-12T00:00:00.000Z", overdue_days: 3 };
const headersOf = () => screen.getAllByRole("columnheader").map((header) => header.textContent);

describe("AC24: Dalam Perjalanan with ETA and delay in the QC list", () => {
    it("AC24: an awaiting incoming from a shipment shows Dalam Perjalanan, the ETA, and Terlambat 3 hari", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: SHIPMENT })]);
        expect(screen.getByText("Dalam Perjalanan")).toBeTruthy();
        expect(screen.queryByText("Menunggu Terima")).toBeNull();
        expect(screen.getByText("12 Des 2026")).toBeTruthy();
        expect(screen.getByText("Terlambat 3 hari")).toBeTruthy();
        expect(headersOf()).toContain("ETA");
    });

    it("shows the ETA without a pill when the shipment is not late", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: { ...SHIPMENT, overdue_days: null } })]);
        expect(screen.getByText("12 Des 2026")).toBeTruthy();
        expect(screen.queryByText(/Terlambat/)).toBeNull();
    });

    it("keeps Menunggu Terima and shows - for an awaiting incoming without a shipment", () => {
        view([row({ status: "AWAITING_RECEIPT", received_on: null, receipt: null, shipment: null })]);
        expect(screen.getByText("Menunggu Terima")).toBeTruthy();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
        expect(screen.getByTestId("incoming-eta").textContent).toBe("-");
    });

    it("keeps the normal status label of a received incoming that has a shipment", () => {
        view([row({ status: "QUANTITY_CHECK", shipment: { ...SHIPMENT, overdue_days: null } })]);
        expect(screen.getByText("Cek Kuantitas")).toBeTruthy();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
    });
});
