/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { ResponseQCIncomingListRowSchema } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { formatSjDate } from "@/features/qc/qc-format";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { wireIncoming } from "../qc.fixtures";

const rows = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
    useIncomingList: () => ({ data: { items: rows.items }, isLoading: false, isError: false }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

import { PurchaseOrderQCCoverage } from "@/features/qc/incoming/components/po-qc-coverage";

// reason: a fixture of the fields the coverage reads; the rest of the PO response is not rendered here.
const po = { slug: "po-1", category: "LOCAL", status: "PARTIALLY_RECEIVED", items: [{ slug: "item-1", rm: { slug: "rm-a", code: "RM-A", name: "Bahan A", uom: "Pcs" }, ordered_qty: 10, open_qty: 0 }], item_quantities: null } as unknown as ResponsePurchaseOrderDTO;
const row = (overrides: Record<string, unknown>) => ResponseQCIncomingListRowSchema.parse({ ...wireIncoming, ...overrides });

afterEach(() => cleanup());

// The arrivals of a PO name the SJ number with the mark of an internal one (final-decision BR67, AC95).
describe("PO coverage: the SJ number of each arrival (AC95)", () => {
    it("AC95 SJ-2612-IMP-005 shows with Nomor internal; SJ-01 and a replaced number show without it", () => {
        rows.items = [
            row({ slug: "inc-a", incoming_number: "QCI-A", delivery_note_number: "SJ-2612-IMP-005", delivery_note_date: "2026-12-22", delivery_note_number_internal: true }),
            row({ slug: "inc-b", incoming_number: "QCI-B", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-20", delivery_note_number_internal: false, internal_batch_number: "SJ-01" }),
            row({ slug: "inc-c", incoming_number: "QCI-C", delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21", delivery_note_number_internal: false }),
        ];
        render(<Provider store={signInWith(["qc:incoming:read"])}><PurchaseOrderQCCoverage po={po} /></Provider>);

        const entry = (code: string) => within(screen.getByText(code).closest("li")!);
        expect(entry("QCI-A").getByText(new RegExp(`SJ SJ-2612-IMP-005 \\(${formatSjDate("2026-12-22")}\\)`))).toBeTruthy();
        expect(entry("QCI-A").getByText("Nomor internal")).toBeTruthy();
        expect(entry("QCI-B").getByText(/SJ SJ-01/)).toBeTruthy();
        expect(entry("QCI-B").queryByText("Nomor internal")).toBeNull();
        expect(entry("QCI-C").getByText(/SJ SJ\/XII\/778/)).toBeTruthy();
        expect(entry("QCI-C").queryByText("Nomor internal")).toBeNull();
    });
});
