/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/qc/issue/issue.service", () => ({ create: vi.fn() }));

import { ResponseQCIncomingListSchema, ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError } from "@/lib/api";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import * as issueService from "@/features/qc/issue/issue.service";
import { IssueCreateNotice, IssueDialog as Dialog } from "@/features/qc/issue/components/issue-dialog";
import { useIssueCreate } from "@/features/qc/issue/use.issue";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { getDefaultStore } from "jotai";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { currentUserAtom } from "@/features/auth/auth.store";
import { testUser } from "../../purchase/tracking/render-with-store";
import { plainLot, wireIncoming, wireItemFields, wirePage } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient, stayUnknown } from "../qc.render";

const counted = ResponseQCIncomingSchema.parse({
    ...wireIncoming,
    status: "QUALITY_CHECK",
    items: [{
        slug: "item-1", po_item_slug: "poi-1", ...wireItemFields({ sku: "RM01", name: "Alkohol", unit: "KG" }), item_unit_qty: 100,
        delivery_note_qty: 100, allocated_qty: 0, received_qty: 100, accepted_qty: 100, difference_qty: 0,
        lots: [{
            slug: "lot-1", lot_code: "LOT-0001", version: 3, supplier_batch: null, receipt_item_slug: "rci-1",
            received_qty: 100, accepted_qty: 100, counted_at: "2026-10-17T10:00:00.000Z", good_qty: 100, hold_qty: 0, reject_qty: 0,
            allocated_good_qty: 0, free_good_qty: 100, permanent_issue_qty: 0, outstanding_loan_qty: 0, surplus_remainder_qty: 0, ...plainLot,
            counts: [], decisions: [], corrections: [],
        }],
    }],
});

/** The page part that owns the attempt. */
function IssueDialog(props: { open: boolean; onOpenChange: (open: boolean) => void; incomingSlug: string }) {
    const create = useIssueCreate();
    return (
        <>
            {create.uncertain && !props.open && <IssueCreateNotice create={create} onOpen={() => props.onOpenChange(true)} />}
            <Dialog {...props} create={create} />
        </>
    );
}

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
    const { client, wrapper } = setupQueryClient();
    client.setQueryData(detailKey(incoming.slug), incoming);
    render(<IssueDialog open onOpenChange={vi.fn()} incomingSlug={incoming.slug} />, { wrapper });
    expect(await screen.findByText("LOT-0001")).toBeTruthy();
};

const postButton = () => screen.getByRole("button", { name: "Posting Pengeluaran" });

// The Incoming choice names the SJ number with the mark of an internal one (final-decision BR67, AC95).
describe("IssueDialog internal SJ number (AC95)", () => {
    it("AC95 the choice of SJ-2612-IMP-005 has (Nomor internal); SJ-01 and a replaced number have none", async () => {
        const row = (slug: string, code: string, fields: Record<string, unknown>) => ResponseQCIncomingSchema.parse({ ...counted, slug, incoming_number: code, ...fields });
        const rows = [
            row("inc-a", "QCI-A", { delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true }),
            row("inc-b", "QCI-B", { delivery_note_number: "SJ-01", delivery_note_number_internal: false, internal_batch_number: "SJ-01" }),
            row("inc-c", "QCI-C", { delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false }),
        ];
        vi.mocked(incomingService.list).mockResolvedValue(ResponseQCIncomingListSchema.parse({ ...wirePage(rows[0], {}), items: rows, total: 3 }));
        const { wrapper } = setupQueryClient();
        render(<IssueDialog open onOpenChange={vi.fn()} incomingSlug="" />, { wrapper });

        // The choice waits for the list read: it is off while the read runs.
        const choice = screen.getByRole<HTMLButtonElement>("combobox", { name: "Pilih Incoming" });
        await waitFor(() => expect(choice.disabled).toBe(false));
        fireEvent.click(choice);

        expect(await screen.findByText("QCI-A · SJ SJ-2612-IMP-005 (Nomor internal)")).toBeTruthy();
        expect(screen.getByText("QCI-B · SJ SJ-01")).toBeTruthy();
        expect(screen.getByText("QCI-C · SJ SJ/XII/778")).toBeTruthy();
    });
});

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

    // Review r1 F1 (user decision 19 October 2026): Goods Issue takes GOOD or HOLD stock only.
    it("offers only GOOD and HOLD as the source condition", async () => {
        await openWith(counted);

        fireEvent.click(screen.getByRole("combobox", { name: "Kondisi" }));

        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["GOOD", "Belum diputuskan"]);
    });

    // Review r1 F2: a new lot row starts on the condition that has a free balance.
    const withBalance = (free_good_qty: number, hold_qty: number) => ResponseQCIncomingSchema.parse({
        ...counted,
        items: counted.items!.map((item) => ({
            ...item,
            lots: item.lots.map((lot) => ({ ...lot, good_qty: free_good_qty, free_good_qty, hold_qty, reject_qty: 100 - free_good_qty - hold_qty })),
        })),
    });
    const conditionTrigger = () => screen.getByRole("combobox", { name: "Kondisi" });

    it.each([
        { free_good_qty: 60, hold_qty: 0, expected: "GOOD" },
        { free_good_qty: 0, hold_qty: 40, expected: "Belum diputuskan" },
        { free_good_qty: 60, hold_qty: 40, expected: "Belum diputuskan" },
        { free_good_qty: 0, hold_qty: 0, expected: "Belum diputuskan" },
    ])("starts a lot row with free GOOD $free_good_qty and HOLD $hold_qty on $expected", async ({ free_good_qty, hold_qty, expected }) => {
        await openWith(withBalance(free_good_qty, hold_qty));

        expect(conditionTrigger().textContent).toContain(expected);
        expect(screen.getByText(new RegExp(`tersedia ${expected === "GOOD" ? free_good_qty : hold_qty} KG`))).toBeTruthy();
    });

    it("BR50: an undecided quantity is Belum diputuskan, and only a lot on HOLD says HOLD", async () => {
        const undecided = withBalance(60, 40);
        await openWith(undecided);
        expect(screen.getByText(/^Belum diputuskan 40 · GOOD bebas 60/)).toBeTruthy();
        expect(screen.queryByText(/HOLD/)).toBeNull();
        cleanup();
        await openWith(ResponseQCIncomingSchema.parse({
            ...undecided,
            items: undecided.items!.map((item) => ({ ...item, lots: item.lots.map((lot) => ({ ...lot, quality_status: "HOLD" })) })),
        }));
        expect(screen.getByText(/^HOLD 40 · GOOD bebas 60/)).toBeTruthy();
    });

    const fillLoan = () => {
        fireEvent.change(screen.getByLabelText("Penerima"), { target: { value: "Rina" } });
        fireEvent.change(screen.getByLabelText("Lokasi penguasaan barang"), { target: { value: "Lab" } });
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "10" } });
    };

    it("DS-M07 FS12: a lost answer keeps the entries read-only through a close, and Kirim Ulang sends the same request", async () => {
        vi.mocked(issueService.create).mockRejectedValueOnce(new TypeError("Failed to fetch"));
        const { client, wrapper } = setupQueryClient();
        client.setQueryData(detailKey(counted.slug), counted);
        const onOpenChange = vi.fn();
        const ui = (open: boolean) => <IssueDialog open={open} onOpenChange={onOpenChange} incomingSlug={counted.slug} />;
        const { rerender } = render(ui(true), { wrapper });
        await screen.findByText("LOT-0001");
        fillLoan();
        fireEvent.click(postButton());
        expect(await screen.findByText("Status penyimpanan belum pasti")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Posting Pengeluaran" })).toBeNull();
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        await stayUnknown();
        expect(onOpenChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
        await leaveUnknown();
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
        rerender(ui(false));
        fireEvent.click(screen.getByRole("button", { name: "Lihat Pengeluaran" }));
        expect(onOpenChange).toHaveBeenLastCalledWith(true);
        rerender(ui(true));

        await screen.findByText("LOT-0001");
        const quantity = screen.getByLabelText<HTMLInputElement>("Jumlah");
        expect(quantity.value).toBe("10");
        expect(quantity.closest("fieldset")?.disabled).toBe(true);
        vi.mocked(issueService.create).mockResolvedValueOnce({ slug: "iss-1", issue_number: "QCG-1" } as never);
        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await waitFor(() => expect(onOpenChange).toHaveBeenLastCalledWith(false));
        const [first, second] = vi.mocked(issueService.create).mock.calls;
        expect(second![0]).toEqual(first![0]);
    });

    it("a refusal shows at its field, and the next save has a new key", async () => {
        vi.mocked(issueService.create).mockRejectedValue(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR", details: [{ path: "items.0.qty", message: "Melebihi sisa" }] }));
        await openWith(counted);
        fillLoan();
        fireEvent.click(postButton());
        expect(await screen.findByText("Melebihi sisa")).toBeTruthy();
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "5" } });
        fireEvent.click(postButton());
        await waitFor(() => expect(issueService.create).toHaveBeenCalledTimes(2));
        const [first, second] = vi.mocked(issueService.create).mock.calls;
        expect(second![0].idempotency_key).not.toBe(first![0].idempotency_key);
    });

    // full-inspection BR19 (A10): 5 issues of a "Cek ulang" wait in the lot of 1.000, so 994 can leave it and 995 cannot.
    it("full-inspection AC46: 995 from HOLD shows the refusal above the save button, and 994 is saved", async () => {
        const REFUSAL = "Koreksi Cek ulang dulu";
        vi.mocked(issueService.create).mockRejectedValueOnce(new ApiClientError(400, REFUSAL, { code: "QC_STATE_INVALID" }))
            .mockResolvedValueOnce({ slug: "iss-1", issue_number: "QCG-1" } as never);
        const balance = { received_qty: 1000, accepted_qty: 1000, good_qty: 0, free_good_qty: 0, hold_qty: 1000, reject_qty: 0 };
        await openWith(ResponseQCIncomingSchema.parse({ ...counted, items: counted.items!.map((item) => ({ ...item, lots: item.lots.map((lot) => ({ ...lot, ...balance })) })) }));
        fillLoan();
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "995" } });
        fireEvent.click(postButton());
        const alert = await screen.findByText(REFUSAL);
        expect(alert.compareDocumentPosition(postButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(screen.getByLabelText<HTMLInputElement>("Jumlah").value).toBe("995");
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "994" } });
        fireEvent.click(postButton());
        await waitFor(() => expect(issueService.create).toHaveBeenCalledTimes(2));
        expect(vi.mocked(issueService.create).mock.calls.map(([body]) => body.items[0])).toMatchObject([{ source_condition: "HOLD", qty: 995 }, { source_condition: "HOLD", qty: 994 }]);
        await waitFor(() => expect(screen.queryByText(REFUSAL)).toBeNull());
    });

    it("AC64: a loan of 10 with the purpose Prodev is sent", async () => {
        vi.mocked(issueService.create).mockRejectedValue(new Error("the request is enough here"));
        await openWith(counted);
        fireEvent.click(screen.getByRole("combobox", { name: "Tujuan" }));
        fireEvent.click(await screen.findByRole("option", { name: "Prodev" }));
        fireEvent.change(screen.getByLabelText("Penerima"), { target: { value: "Rina" } });
        fireEvent.change(screen.getByLabelText("Lokasi penguasaan barang"), { target: { value: "Lab Prodev" } });
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "10" } });
        fireEvent.click(postButton());
        await waitFor(() => expect(issueService.create).toHaveBeenCalledTimes(1));
        expect(vi.mocked(issueService.create).mock.calls[0]![0]).toMatchObject({
            type: "LOAN", purpose: "PRODEV", recipient_name: "Rina", items: [{ lot_slug: "lot-1", source_condition: "GOOD", qty: 10 }],
        });
    });
});

describe("IssueDialog focus after a refused save (DS-O04)", () => {
    const save = () => { postButton().focus(); fireEvent.click(postButton()); };

    it("the first empty field of the form gets the focus", async () => {
        await openWith(counted);
        save();
        await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Penerima")));
        expect(issueService.create).not.toHaveBeenCalled();
    });

    it("a refused select of the server gets the focus after the form opens again", async () => {
        await openWith(counted);
        fireEvent.change(screen.getByLabelText("Penerima"), { target: { value: "Lab" } });
        fireEvent.change(screen.getByLabelText("Lokasi penguasaan barang"), { target: { value: "Rak 1" } });
        fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "1" } });
        vi.mocked(issueService.create).mockRejectedValueOnce(new ApiClientError(422, "Periksa isian", { code: "VALIDATION_ERROR", details: [{ path: "items.0.source_condition", message: "Kondisi tidak tersedia" }] }));
        save();
        await screen.findByText("Kondisi tidak tersedia");
        await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Kondisi" })));
    });
});
