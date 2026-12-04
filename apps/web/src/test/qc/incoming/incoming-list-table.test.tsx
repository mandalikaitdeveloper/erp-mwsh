/** @vitest-environment jsdom */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search }: { children: ReactNode; to?: string; search?: unknown }) => <a data-to={to} data-search={JSON.stringify(search)}>{children}</a>,
}));

import { QueryQCIncomingSchema, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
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
const search = QueryQCIncomingSchema.parse({ search: "SJ-01", status: "QUANTITY_CHECK", page: 2, take: 25 });
const view = (rows: ReturnType<typeof row>[]) => render(<IncomingListTable rows={rows} total={rows.length} search={search} onPage={vi.fn()} onTake={vi.fn()} />);

describe("IncomingListTable destination (AC12)", () => {
    it("shows the QC warehouse and the destination when the incoming holds one", () => {
        view([row()]);
        expect(screen.getByText("Tujuan Gudang RM")).toBeTruthy();
        const link = screen.getByText(wireIncoming.incoming_number).closest("a");
        expect(JSON.parse(link!.dataset.search!)).toEqual({ queue: search });
    });

    it("reads a null destination of an incoming created by an arrival without failing", () => {
        view([row({ destination_warehouse: null })]);
        expect(screen.getAllByText("Gudang QC").length).toBeGreaterThan(0);
        expect(screen.queryByText(/^Tujuan /)).toBeNull();
    });
});
