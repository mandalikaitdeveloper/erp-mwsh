/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming, wireIncomingItem } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";
import * as service from "@/features/qc/incoming/incoming.service";
import { useIncomingReceive, useIncomingReceiveSlot } from "@/features/qc/incoming/use.incoming";
import { IncomingReceiveDialog } from "@/features/qc/incoming/components/incoming-receive-dialog";

vi.mock("@/components/ui/form/date-picker", () => import("@/test/purchase/tracking/date-picker.stub"));
vi.mock("@/components/ui/form/select", () => import("@/test/purchase/tracking/select.stub"));

const ROLL = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } };
const FG = { sku: "KTP-GOR", name: "Kertas Tester GOR", type: "FG" as const, unit: "PCS" };

const incomingOf = (items: Record<string, unknown>[], overrides: Record<string, unknown> = {}): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
    ...wireIncoming, items, timeline: [], attachments: [], ...overrides,
});

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

// The destination choices, the refusals of the receive, and the box lines are covered by incoming-receive-dialog.test.tsx
// and incoming-receive-outcome.test.tsx (main's Terima Fisik dialog). This file keeps the item identity and the units (AC13, AC35).
describe("Terima Fisik at the QC Warehouse shows the item and its units (AC13, AC35)", () => {
    // An arrival with a stored Surat Jalan: the dialog needs no file. The FG item has no pair: only its type counts (BR13).
    const arrival = (): ResponseQCIncomingDTO => incomingOf([
        wireIncomingItem({ slug: "item-rm", po_item_slug: "po-rm", lots: [] }, ROLL),
        wireIncomingItem({ slug: "item-fg", po_item_slug: "po-fg", delivery_note_qty: 100, allocated_qty: 100, lots: [], item_unit_qty: 100 }, FG),
    ], {
        status: "AWAITING_RECEIPT", delivery_note_number: "SJ-01", delivery_note_date: "2026-12-08", received_on: null,
        attachments: [{
            slug: "sj-0123", owner_type: "INCOMING", document_type: "DELIVERY_NOTE", title: "SJ", original_name: "sj.pdf", mime_type: "application/pdf",
            size_bytes: 2048, uploaded_by: "p@example.com", created_at: "2026-12-08T03:00:00.000Z", deleted_at: null,
        }],
    });
    function Host({ incoming }: { incoming: ResponseQCIncomingDTO }): ReactNode {
        const slot = useIncomingReceiveSlot();
        const receive = useIncomingReceive(incoming.slug, slot);
        return <IncomingReceiveDialog open onOpenChange={vi.fn()} incoming={incoming} receive={receive} reload={async () => true} />;
    }
    const dialog = () => within(screen.getByRole("dialog"));

    beforeEach(() => {
        vi.spyOn(service, "destinationWarehouses").mockResolvedValue([
            { slug: "gudang-rm-a", name: "Gudang Utama RM", kind: "RM" as const },
            { slug: "gudang-fg-a", name: "Gudang Utama FG", kind: "FG" as const },
        ]);
    });

    it("AC13: states that the goods go into Gudang QC and shows the SJ quantity in ROLL with 1.500 PCS", async () => {
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        expect(dialog().getAllByText((_, node) => node?.tagName === "P" && node.textContent?.replace(/\s+/g, " ").trim() === "Masuk ke Gudang QC").length).toBeGreaterThan(0);
        expect(dialog().getByText("SHR-10")).toBeDefined();
        expect(dialog().getAllByText("3 ROLL").length).toBeGreaterThan(0);
        expect(dialog().getAllByText("= 1.500 PCS").length).toBeGreaterThan(0);
    });

    it("AC35: the FG item shows its SKU and the FG chip, and no equivalent while the line unit is the item unit", async () => {
        render(<Host incoming={arrival()} />, { wrapper: setupQueryClient().wrapper });
        // The legend is the item identity (QCItemIdentity): SKU, name, and type chip. The box lines are groups that name the item too.
        const fieldset = within(dialog().getByRole("group", { name: "KTP-GOR Kertas Tester GOR FG" }));
        expect(fieldset.getByText("KTP-GOR")).toBeDefined();
        expect(fieldset.getByText("FG")).toBeDefined();
        expect(fieldset.queryByText(/^= [\d.,]+ PCS$/)).toBeNull();
    });
});
