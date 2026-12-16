/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/qc/issue/issue.service", () => ({ create: vi.fn() }));

import { ResponseQCIncomingDetailSchema } from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as issueService from "@/features/qc/issue/issue.service";
import { IssueDialog } from "@/features/qc/issue/components/issue-dialog";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { getDefaultStore } from "jotai";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import { testUser } from "../../purchase/tracking/render-with-store";
import { wireIncoming, wireIncomingItem, wireIncomingLot } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";

const ROLL = { unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } } as const;
const KG = { sku: "ALK-01", name: "Alkohol", unit: "KG" } as const;

// A counted lot with its remaining GOOD, in the line unit (BR39).
const countedOf = (fields: typeof ROLL | typeof KG, good: number) => ResponseQCIncomingDetailSchema.parse({
    ...wireIncoming,
    status: "QUALITY_CHECK",
    items: [wireIncomingItem({
        lots: [wireIncomingLot({ version: 3, received_qty: good, accepted_qty: good, good_qty: good, hold_qty: 0, free_good_qty: good }, fields)],
    }, fields)],
});
const counted = countedOf(KG, 100);

const store = getDefaultStore();
const detailKey = (slug: string) => [...qcIncomingKeys.detail(slug), authScopeFromStore(store)];

beforeEach(() => {
    store.set(currentUserAtom, testUser(["qc:incoming:read"]));
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => {
    cleanup();
    store.set(currentUserAtom, null);
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

const openWith = async (incoming: typeof counted) => {
    // The mount refetch must return the same Incoming, not the one of an earlier test.
    vi.mocked(incomingService.detail).mockResolvedValue(incoming);
    const { client, wrapper } = setupQueryClient();
    client.setQueryData(detailKey(incoming.slug), incoming);
    render(<IssueDialog open onOpenChange={vi.fn()} incomingSlug={incoming.slug} />, { wrapper });
    expect(await screen.findByText("LOT-0001")).toBeTruthy();
};

const postButton = () => screen.getByRole("button", { name: "Posting Pengeluaran" });

describe("IssueDialog", () => {
    // UIT D2: opened from the Incoming detail, the detail is already in the cache when the dialog opens.
    it("shows the counted lot rows when it opens with a cached Incoming", async () => {
        const { client, wrapper } = setupQueryClient();
        client.setQueryData(detailKey(counted.slug), counted);
        const view = render(<IssueDialog open={false} onOpenChange={vi.fn()} incomingSlug={counted.slug} />, { wrapper });

        view.rerender(<IssueDialog open onOpenChange={vi.fn()} incomingSlug={counted.slug} />);

        expect(await screen.findByText("LOT-0001")).toBeTruthy();
        expect(document.getElementById("rows.0.qty")).not.toBeNull();
    });

    it("shows the counted lot rows when the Incoming detail loads after the dialog opens", async () => {
        vi.mocked(incomingService.detail).mockResolvedValue(counted);
        const { wrapper } = setupQueryClient();
        render(<IssueDialog open onOpenChange={vi.fn()} incomingSlug={counted.slug} />, { wrapper });

        expect(await screen.findByText("LOT-0001")).toBeTruthy();
        expect(incomingService.detail).toHaveBeenCalledWith(counted.slug, expect.any(Function));
        expect(postButton().hasAttribute("disabled")).toBe(false);
    });

    it("disables the post button while no lot row exists", async () => {
        const { client, wrapper } = setupQueryClient();
        client.setQueryData(detailKey(counted.slug), counted);
        render(<IssueDialog open onOpenChange={vi.fn()} incomingSlug={counted.slug} />, { wrapper });
        expect(await screen.findByText("LOT-0001")).toBeTruthy();
        expect(postButton().hasAttribute("disabled")).toBe(false);

        fireEvent.click(screen.getByRole("button", { name: "Hapus baris lot LOT-0001" }));

        expect(screen.queryByText("LOT-0001")).toBeNull();
        expect(postButton().hasAttribute("disabled")).toBe(true);
    });

    // BR33 (AC43): a goods issue of an item lot takes the remaining GOOD only. The HOLD choice and the old
    // "start on HOLD" cases of the RM flow are retired (L234).
    it("offers no source condition choice: the row takes the remaining GOOD", async () => {
        await openWith(counted);

        expect(screen.queryByRole("combobox", { name: "Kondisi" })).toBeNull();
        expect(screen.queryByRole("button", { name: /Tambah kondisi lain/ })).toBeNull();
        expect(screen.getByText(/Sisa GOOD 100 KG/)).toBeTruthy();
    });

    it("shows SKU, name with chip, the line unit, and the item unit equivalent of the lot (AC35)", async () => {
        await openWith(countedOf(ROLL, 3));

        expect(screen.getByText("SHR-10")).toBeTruthy();
        expect(screen.getByText("Shrink 10")).toBeTruthy();
        expect(screen.getByText("RM")).toBeTruthy();
        expect(screen.getByText(/Sisa GOOD 3 ROLL/)).toBeTruthy();
        expect(screen.getByText("= 1.500 PCS")).toBeTruthy();
    });

    // AC43: 4 of a remaining GOOD of 3 is refused before the request leaves.
    it("refuses a quantity above the remaining GOOD of the lot and sends nothing", async () => {
        await openWith(countedOf(ROLL, 3));
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "4" } });
        fireEvent.change(screen.getByLabelText(/Penerima/), { target: { value: "Lab" } });

        fireEvent.click(postButton());

        expect(await screen.findByText("Jumlah melebihi sisa GOOD lot (3 ROLL)")).toBeTruthy();
        expect(issueService.create).not.toHaveBeenCalled();
    });

    it("posts a quantity equal to the remaining GOOD with the GOOD source condition", async () => {
        vi.mocked(issueService.create).mockResolvedValue({ slug: "iss-1" } as never);
        await openWith(countedOf(ROLL, 3));
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "3" } });
        fireEvent.change(screen.getByLabelText(/Penerima/), { target: { value: "Lab" } });

        fireEvent.click(postButton());

        await waitFor(() => expect(issueService.create).toHaveBeenCalled());
        expect(vi.mocked(issueService.create).mock.calls[0]![0].items).toEqual([
            { lot_slug: "lot-1", expected_lot_version: 3, source_condition: "GOOD", qty: 3 },
        ]);
    });
});
