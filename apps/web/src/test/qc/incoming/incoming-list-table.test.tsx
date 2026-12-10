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
        view([row({ sj_number: null, sj_date: null })]);
        expect(screen.getByText("SJ - · -")).toBeTruthy();
    });
});

describe("IncomingListTable destination (AC12)", () => {
    it("shows the QC warehouse and the destination when the incoming holds one", () => {
        view([row()]);
        expect(screen.getByText(/Gudang QC → Gudang RM/)).toBeTruthy();
    });

    it("reads a null destination of an incoming created by an arrival without failing", () => {
        view([row({ destination_warehouse: null })]);
        expect(screen.getByText(/Gudang QC → —/)).toBeTruthy();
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
