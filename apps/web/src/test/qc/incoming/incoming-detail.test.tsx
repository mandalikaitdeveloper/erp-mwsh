/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "jotai";
import { QueryQCIncomingSchema, ResponseQCIncomingSchema, type QueryQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import type { ResponseQCAttachmentDTO } from "@erp/shared/qc/attachment/attachment.schema";

// Radix measures its popovers; jsdom has no ResizeObserver.
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;

const { printMock } = vi.hoisted(() => ({ printMock: vi.fn() }));
vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: printMock }));

const heldPermissions = new Set<string>();
let incoming: ResponseQCIncomingDTO;

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search, params }: { children: ReactNode; to?: string; search?: unknown; params?: unknown }) => <a data-to={to} data-search={JSON.stringify(search)} data-params={JSON.stringify(params)}>{children}</a>,
    useNavigate: () => vi.fn(),
    useBlocker: () => ({ status: "idle", proceed: vi.fn(), reset: vi.fn() }),
}));
vi.mock("@/components/providers/page-title", () => ({ usePageTitle: () => undefined }));
vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => heldPermissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((permission) => heldPermissions.has(permission)),
        hasAll: (permissions: string[]) => permissions.every((permission) => heldPermissions.has(permission)),
        isSuperAdmin: false,
        perms: [...heldPermissions],
    }),
}));
// The real <Can> inside a marker, so a test can tell which permission gate wraps a control (FS01).
vi.mock("@/components/auth/can", async (importOriginal) => {
    const real = await importOriginal<typeof import("@/components/auth/can")>();
    return {
        Can: (props: Parameters<typeof real.Can>[0]) => (
            <div data-can={JSON.stringify({ perm: props.perm, allOf: props.allOf, anyOf: props.anyOf })}>
                <real.Can {...props} />
            </div>
        ),
    };
});
// A page case of a save with its refresh reads the real detail through the spied service (realDetail).
let realDetail = false;
vi.mock("@/features/qc/incoming/use.incoming", async (importOriginal) => {
    const real = await importOriginal<typeof import("@/features/qc/incoming/use.incoming")>();
    return {
        ...real,
        useIncomingDetail: (slug: string) => realDetail ? real.useIncomingDetail(slug)
            : { data: incoming, isLoading: false, isError: false, error: null, refetch: vi.fn() },
        useIncomingCorrect: () => ({ mutateAsync: vi.fn(), isPending: false }),
    };
});

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { PERMISSIONS } from "@/shared/permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { qcCategoryRead } from "@/features/qc/qc-category-permissions";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { formatAuditTime, formatBusinessDate, formatSjDate } from "@/features/qc/qc-format";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { plainDecision, wireBatchIncoming, wireBatchLot, wireDecidedLot, wireIncoming, wireItemFields } from "../qc.fixtures";
import { leaveUnknown, setupQueryClient } from "../qc.render";
import { UUID } from "./render-incoming-hook";
import { wireDecision } from "./decision.fixtures";

const attachment = (slug: string, title: string): ResponseQCAttachmentDTO => ({
    slug,
    owner_type: "INCOMING",
    document_type: "PACKING_LIST",
    title,
    original_name: `${slug}.pdf`,
    mime_type: "application/pdf",
    size_bytes: 2048,
    uploaded_by: "purchase@example.com",
    created_at: new Date("2026-11-20T03:00:00.000Z"),
    deleted_at: null,
});

const arrival = (): ResponseQCIncomingDTO =>
    ({
        ...wireIncoming,
        status: "AWAITING_RECEIPT",
        received_on: null,
        receipt: null,
        created_at: new Date("2026-10-16T10:00:00.000Z"),
        updated_at: new Date("2026-10-17T10:00:00.000Z"),
        items: [],
        timeline: [],
        attachments: [attachment("att-pl", "Packing List SJ-001")],
    }) as unknown as ResponseQCIncomingDTO;

const withLot = (counted: boolean, receiveCorrected = false): ResponseQCIncomingDTO => ({
    ...arrival(),
    status: "QUANTITY_CHECK",
    items: [{
        slug: "item-1", po_item_slug: "po-item-1", ...wireItemFields({ sku: "RM1", name: "Bahan A", unit: "KG" }), item_unit_qty: 10,
        delivery_note_qty: 10, allocated_qty: 10, received_qty: 10, accepted_qty: 10, difference_qty: 0,
        lots: [{
            slug: "lot-1", lot_code: "LOT-001", version: 2, supplier_batch: null, received_qty: 10, accepted_qty: 10,
            counted_at: counted ? "2026-10-17T11:00:00.000Z" : null, hold_qty: counted ? 10 : 0, good_qty: 0, reject_qty: 0,
            allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
            counts: counted ? [{
                slug: "count-1", matches_delivery_note: false, expected_qty: 10, previous_qty: 10, actual_qty: 9, delta_qty: -1,
                reason: "Hitung awal", occurred_on: "2026-10-17", created_by: "qc@example.com",
                created_at: new Date("2026-10-17T11:00:00.000Z"), reversed: false,
                opened_box_count: null, minimum_opened_box_count: null, opened_box_reason: null, over_receipt_reason: null, note: "Hitung awal", box_lines: [], outcome: "RELEASED", ba_number: null, ba_files: [],
            }] : [], decisions: [], corrections: receiveCorrected ? [{
                slug: "correction-1", kind: "RECEIVE", source_event_slug: "lot-1", reason: "Koreksi penerimaan",
                occurred_on: "2026-10-17", created_by: "qc@example.com", created_at: new Date("2026-10-17T11:00:00.000Z"),
            }] : [],
        }],
    }] as unknown as ResponseQCIncomingDTO["items"],
});

const renderDetail = (tab?: "Dokumen" | "Riwayat", listSearch?: QueryQCIncomingDTO) => {
    const { wrapper } = setupQueryClient();
    const result = render(<IncomingDetailPage slug="inc-1" listSearch={listSearch} />, { wrapper });
    if (tab) fireEvent.mouseDown(screen.getByRole("tab", { name: new RegExp(tab) }), { button: 0 });
    return result;
};

afterEach(() => {
    cleanup();
    heldPermissions.clear();
});

describe("IncomingDetailPage Lampiran permission matrix", () => {
    it("with the QC create and read keys but without the Purchase category read key: no Tambah Lampiran, no Hapus, no Unduh", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingCreate);
        heldPermissions.add(PERMISSIONS.qc.incomingRead);

        renderDetail("Dokumen");

        expect(screen.queryByRole("button", { name: "Tambah Lampiran" })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Unduh / })).toBeNull();
    });

    it("with the category read key and the create key: Tambah Lampiran, Hapus, and Unduh show", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingCreate);
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail("Dokumen");

        expect(screen.getByRole("button", { name: "Tambah Lampiran" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Aksi lainnya Packing List SJ-001" })).toBeDefined();
    });

    it("with the category read key but without the create key: Unduh shows, Tambah Lampiran and Hapus stay hidden", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail("Dokumen");

        expect(screen.getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Unduh Packing List SJ-001" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Tambah Lampiran" })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
    });
});

describe("IncomingDetailPage Lampiran write controls sit under <Can> (FS01)", () => {
    const grantAll = () => {
        heldPermissions.add(PERMISSIONS.qc.incomingCreate);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
    };
    const gateOf = (button: HTMLElement) => JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;

    it("gates Tambah Lampiran and Hapus on the QC create key together with the category read key", () => {
        incoming = arrival();
        grantAll();

        renderDetail("Dokumen");

        const expected = [PERMISSIONS.qc.incomingCreate, qcCategoryRead(incoming.po.category)];
        expect(gateOf(screen.getByRole("button", { name: "Tambah Lampiran" }))?.allOf).toEqual(expected);
        expect(gateOf(screen.getByRole("button", { name: "Aksi lainnya Packing List SJ-001" }))?.allOf).toEqual(expected);
    });

    it("keeps Tambah Lampiran but hides Hapus after the receive", () => {
        incoming = { ...arrival(), status: "QUANTITY_CHECK" };
        grantAll();

        renderDetail("Dokumen");

        expect(screen.getByRole("button", { name: "Tambah Lampiran" })).toBeDefined();
        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
    });

    it("hides Tambah Lampiran and Hapus on a cancelled arrival", () => {
        incoming = { ...arrival(), status: "CANCELLED" };
        grantAll();

        renderDetail("Dokumen");

        expect(screen.queryByRole("button", { name: "Tambah Lampiran" })).toBeNull();
        expect(screen.queryByRole("button", { name: /^Hapus / })).toBeNull();
    });
});

/** Every key of a count (ui.md → Permission matrix). */
const countKeys = () => [PERMISSIONS.qc.incomingCount, qcCategoryRead(incoming.po.category), poPermission(incoming.po.category, "receive")];
const grantCount = (without?: string) => countKeys().filter((key) => key !== without).forEach((key) => heldPermissions.add(key));

/** Every key of Terima Fisik (ui.md → Permission matrix). The server checks the same three. */
const receiveKeys = () => [PERMISSIONS.qc.incomingReceive, qcCategoryRead(incoming.po.category), poPermission(incoming.po.category, "receive")];

describe("IncomingDetailPage Terima Fisik (FS01)", () => {
    it.each([0, 1, 2])("hides Terima Fisik without receive key %i", (missing) => {
        incoming = arrival();
        receiveKeys().filter((_, index) => index !== missing).forEach((key) => heldPermissions.add(key));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Terima Fisik" })).toBeNull();
        expect(screen.getByText("Menunggu petugas penerimaan mencatat barang yang tiba.")).toBeDefined();
    });

    it("shows Terima Fisik with all three receive keys", () => {
        incoming = arrival();
        receiveKeys().forEach((key) => heldPermissions.add(key));
        renderDetail();
        expect(screen.getByRole("button", { name: "Terima Fisik" })).toBeDefined();
    });
});

describe("IncomingDetailPage Cetak Penerimaan Barang (form FRM-QC-01)", () => {
    const printKeys = () => [PERMISSIONS.qc.incomingRead, qcCategoryRead(incoming.po.category)];

    it("prints the arrival of a received Incoming with both read keys", async () => {
        incoming = withLot(false);
        printKeys().forEach((key) => heldPermissions.add(key));
        renderDetail();
        fireEvent.click(screen.getByRole("button", { name: "Cetak Penerimaan Barang" }));
        await vi.waitFor(() => expect(printMock).toHaveBeenCalledTimes(1));
        const html = await printMock.mock.calls[0]![0]();
        for (const text of ["Penerimaan Barang Datang", "QCI-2026-0001", "Bahan A", "Aktual Kedatangan", "Inventory Control Staff"]) expect(html).toContain(text);
        printMock.mockReset();
    });

    it.each([0, 1])("has no print without read key %i", (missing) => {
        incoming = withLot(false);
        printKeys().filter((_, index) => index !== missing).forEach((key) => heldPermissions.add(key));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cetak Penerimaan Barang" })).toBeNull();
    });

    it("has no print before Terima Fisik: nothing has arrived yet", () => {
        incoming = arrival();
        printKeys().forEach((key) => heldPermissions.add(key));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cetak Penerimaan Barang" })).toBeNull();
    });
});

describe("IncomingDetailPage count and decision actions", () => {
    it.each([0, 1, 2])("hides Cek Kuantitas without count key %i", (missing) => {
        incoming = withLot(false);
        grantCount(countKeys()[missing]);
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
    });

    it("hides Cek Kuantitas when every lot is counted", () => {
        incoming = withLot(true);
        grantCount();
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
    });

    it("shows Cek Kuantitas with an uncounted lot and all three count keys", () => {
        incoming = withLot(false);
        grantCount();
        renderDetail();
        expect(screen.getByRole("button", { name: "Cek Kuantitas" })).toBeDefined();
    });

    it("hides Cek Kuantitas when the only uncounted lot has a RECEIVE correction", () => {
        incoming = withLot(false, true);
        grantCount();
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
    });

    it("requires the PO category read key before showing Cek Kualitas", () => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        renderDetail();
        expect(screen.queryByRole("button", { name: "Cek Kualitas" })).toBeNull();
    });

    it("shows Cek Kualitas with decide and PO category read keys", () => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        renderDetail();
        expect(screen.getByRole("button", { name: "Cek Kualitas" })).toBeDefined();
    });
});

describe("IncomingDetailPage correction dialogs", () => {
    const grantCorrection = () => {
        heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        heldPermissions.add(poPermission(incoming.po.category, "reverse"));
    };

    // The form itself: incoming-count-correction-dialog.test.tsx.
    it("opens Koreksi Hitung for the chosen count", () => {
        incoming = withLot(true);
        grantCount();
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));

        const dialog = within(screen.getByRole("dialog", { name: "Koreksi Hitung" }));
        expect(dialog.getByText("LOT-001 · Bahan A")).toBeDefined();
        expect(dialog.getByRole("textbox", { name: /^Alasan Koreksi/ })).toBeDefined();
    });

    it("shows Koreksi Hitung with the keys of a count, without QC correct", () => {
        incoming = withLot(true);
        grantCount();
        renderDetail("Riwayat");

        const button = screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ });
        const gate = JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;
        expect(gate?.allOf).toEqual(countKeys());
        expect(heldPermissions.has(PERMISSIONS.qc.incomingCorrect)).toBe(false);
    });

    it.each([0, 1, 2])("hides Koreksi Hitung without count key %i", (missing) => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
        grantCount(countKeys()[missing]);
        renderDetail("Riwayat");
        expect(screen.queryByRole("button", { name: /^Koreksi hitung lot LOT-001/ })).toBeNull();
    });

    it.each(["RECEIVE", "DECISION"] as const)("keeps the reason dialog for %s corrections", (kind) => {
        incoming = withLot(true);
        if (kind === "DECISION") {
            incoming.items![0]!.lots[0]!.decisions = [{
                ...plainDecision, slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null,
                occurred_on: "2026-10-17", created_by: "qc@example.com", created_at: new Date("2026-10-17T11:00:00.000Z"), reversed: false,
            }];
        }
        if (kind === "RECEIVE") grantCorrection();
        else {
            heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
            heldPermissions.add(qcCategoryRead(incoming.po.category));
        }
        renderDetail("Riwayat");

        const label = kind === "RECEIVE" ? "penerimaan lot LOT-001" : "keputusan lot LOT-001";
        const button = screen.getByRole("button", { name: new RegExp(`^Koreksi ${label}`) });
        const gate = JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;
        expect(gate?.allOf).toEqual(kind === "RECEIVE"
            ? [PERMISSIONS.qc.incomingCorrect, qcCategoryRead(incoming.po.category), poPermission(incoming.po.category, "reverse")]
            : [PERMISSIONS.qc.incomingCorrect, qcCategoryRead(incoming.po.category)]);
        fireEvent.click(button);

        expect(screen.getByRole("alertdialog", { name: "Koreksi Transaksi Lot" })).toBeDefined();
        expect(screen.getByLabelText("Alasan")).toBeDefined();
        expect(screen.queryByRole("dialog", { name: "Koreksi Hitung" })).toBeNull();
    });
});

// QCReasonDialog without recovery props, as before special-test N9: a fresh reason on each open, a close after the action.
describe("IncomingDetailPage Batalkan Kedatangan keeps the reason dialog of today", () => {
    afterEach(() => vi.restoreAllMocks());

    it("starts with an empty reason on each open and closes after the cancel is saved", async () => {
        incoming = { ...arrival(), shipment: null };
        heldPermissions.add(PERMISSIONS.qc.incomingCancel);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        const cancel = vi.spyOn(incomingService, "cancel").mockResolvedValue(incoming);
        renderDetail();
        const dialog = () => within(screen.getByRole("alertdialog", { name: "Batalkan Kedatangan" }));
        const reason = () => dialog().getByRole<HTMLTextAreaElement>("textbox", { name: /^Alasan/ });

        fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
        fireEvent.change(reason(), { target: { value: "Supplier salah kirim" } });
        fireEvent.click(dialog().getByRole("button", { name: "Batal" }));
        await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Batalkan Kedatangan" })).toBeNull());
        fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
        expect(reason().value).toBe("");

        fireEvent.change(reason(), { target: { value: "Supplier salah kirim" } });
        fireEvent.click(dialog().getByRole("button", { name: "Batalkan Kedatangan" }));
        await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Batalkan Kedatangan" })).toBeNull());
        expect(cancel.mock.calls.map(([slug, body]) => [slug, { ...body, idempotency_key: UUID.test(body.idempotency_key) }]))
            .toEqual([["inc-1", { expected_version: incoming.version, reason: "Supplier salah kirim", idempotency_key: true }]]);
    });
});

describe("IncomingDetailPage SJ before the receive (AC5)", () => {
    it("AC5: shows - for the SJ number and the SJ date, without a receive hint", () => {
        incoming = { ...arrival(), delivery_note_number: null, delivery_note_date: null };
        renderDetail();

        expect(screen.getByText("- · -")).toBeTruthy();
        expect(screen.queryByText("Diisi gudang saat Terima Fisik")).toBeNull();
    });

    it("shows the SJ number and the SJ date of the Incoming", () => {
        incoming = { ...arrival(), delivery_note_number: "SJ-0912", delivery_note_date: "2026-12-18" };
        renderDetail();

        expect(screen.getByText(`SJ-0912 · ${formatBusinessDate("2026-12-18")}`)).toBeTruthy();
    });
});

describe("Incoming detail navigation", () => {
    it.each([true, false])("T23.7 Riwayat renders the decision snapshot (stored: %s)", (stored) => {
        incoming = withLot(true);
        const item = incoming.items![0]!;
        item.unit.name = "PCS";
        const lot = item.lots[0]!;
        const plan = {
            state: "APPLICABLE", standard: { slug: "std-1", version_number: 1, document_code: "IK.QC.01.01", revision: "00" },
            level: "III", lot_min: 3201, lot_max: 10000, lot_qty: 10000, is_provisional: false,
            cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, re: 22, full_inspection: null,
        } as const;
        lot.sampling_plan = { ...plan, standard: { ...plan.standard, version_number: 2 }, sample_size: 200, ac: 14, re: 15 };
        lot.decisions = [{
            ...plainDecision, slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null, reversed: false,
            occurred_on: "2026-12-05", created_at: new Date("2026-12-05T02:00:00Z"), created_by: "qc@example.com",
            ...(stored && { sampling_plan: plan }),
        }];
        renderDetail("Riwayat");
        const line = screen.getByText(/^Keputusan .*GOOD/).textContent;
        expect(line).toBe("Keputusan 05 Des 2026: GOOD 9 PCS · ISSUE 0 PCS · qc@example.com" +
            (stored ? " · Sampel 315 pcs · Ac 21 / Re 22 · Versi 1" : ""));
    });

    // sampling-standard-simplify BR13: the stored plan keeps the version name, the default mark, and the reason.
    const storedPlan = (standard: { name?: string }, extra: { was_default?: boolean | null; chosen_reason?: string | null }) => ({
        state: "APPLICABLE", standard: { slug: "std-2", version_number: 2, document_code: "", revision: "", ...standard },
        level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false,
        cell_sample_size: 80, cell_ac: 2, sample_size: 80, ac: 2, re: 3, full_inspection: null, ...extra,
    } as const);
    function decisionLine(sampling_plan: ReturnType<typeof storedPlan>) {
        incoming = withLot(true);
        const lot = incoming.items![0]!.lots[0]!;
        incoming.items![0]!.unit.name = "PCS";
        lot.decisions = [{
            ...plainDecision, slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null, reversed: false,
            occurred_on: "2026-12-05", created_at: new Date("2026-12-05T02:00:00Z"), created_by: "qc@example.com", sampling_plan,
        }];
        renderDetail("Riwayat");
        return screen.getByText(/^Keputusan .*GOOD/);
    }
    const head = "Keputusan 05 Des 2026: GOOD 9 PCS · ISSUE 0 PCS · qc@example.com · Sampel 80 pcs · Ac 2 / Re 3 · ";
    it("T18 AC11 AC17 Riwayat keeps the chosen version name, its reason, and the actor, without the Default mark", () => {
        const line = decisionLine(storedPlan({ name: "Kritis AQL 1,0" }, { was_default: false, chosen_reason: "Botol kaca, supplier baru" }));
        expect(line.textContent).toBe(head + "Kritis AQL 1,0 · Alasan standar: Botol kaca, supplier baru");
        expect(within(line).queryByText("Default")).toBeNull();
    });
    it("T18 AC31 Riwayat keeps the Default mark of a version that was the default at the decision", () => {
        const line = decisionLine(storedPlan({ name: "Umum AQL 4,0" }, { was_default: true, chosen_reason: null }));
        expect(line.textContent).toBe(head + "Umum AQL 4,0 Default");
        expect(within(line).getByText("Default")).toBeTruthy();
    });
    it("T18 AC31 a decision stored before the change shows no Default mark", () => {
        const line = decisionLine(storedPlan({ name: "Versi 1" }, {}));
        expect(line.textContent).toBe(head + "Versi 1");
        expect(within(line).queryByText("Default")).toBeNull();
    });

    it("distinguishes unfinished counts, recorded discrepancies and outstanding loans in one receipt", () => {
        incoming = withLot(true);
        const item = incoming.items![0]!;
        const first = item.lots[0]!;
        const waiting = { ...first, slug: "waiting", lot_code: "LOT-002", counted_at: null, counts: [], hold_qty: 10 };
        const loan = { ...first, slug: "loan", lot_code: "LOT-003", hold_qty: 0, outstanding_loan_qty: 9 };
        item.lots = [first, waiting, loan];
        // The reference of an old count can be the SJ quantity. The table compares with the received quantity (BR11).
        first.counts[0]!.expected_qty = 12;
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        renderDetail();
        const recorded = within(screen.getByRole("row", { name: /^LOT-001/ }));
        expect(recorded.getByText("10 KG")).toBeDefined();
        expect(recorded.queryByText("12 KG")).toBeNull();
        expect(recorded.getByText("9 KG")).toBeDefined();
        expect(recorded.getByText("−1 KG")).toBeDefined();
        expect(within(screen.getByRole("list", { name: "Pekerjaan LOT-002" })).getAllByText("Belum dicek")).toHaveLength(2);
        expect(screen.getByText("Menunggu pinjaman")).toBeDefined();
        expect(screen.getByRole("button", { name: "Cek Kuantitas" })).toBeDefined();
        // AC38: the lot without a count has its quality check too.
        expect(screen.getAllByRole("button", { name: "Cek Kualitas" })).toHaveLength(2);
    });

    it("leads a quality inspector to the counted lot when another lot still needs a count", () => {
        incoming = withLot(true);
        const item = incoming.items![0]!;
        item.lots.push({ ...withLot(false).items![0]!.lots[0]!, slug: "lot-2", lot_code: "LOT-002" });
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        renderDetail();
        expect(screen.getByRole("heading", { name: "Cek kualitas tiap lot" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Cek Kualitas" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
    });

    it("describes a pending count to a reader who cannot record one", () => {
        incoming = withLot(false);
        renderDetail();
        expect(screen.getByRole("heading", { name: "Menunggu cek kuantitas" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Cek Kuantitas" })).toBeNull();
    });

    it.each([undefined, QueryQCIncomingSchema.parse({ search: "SJ-71", page: 3, status: "QUANTITY_CHECK" })])("restores the originating queue or the default on direct entry", (query) => {
        incoming = withLot(false);
        renderDetail(undefined, query);
        const link = screen.getByText("Kembali ke daftar Incoming").closest("a");
        expect(JSON.parse(link!.dataset.search!)).toEqual(query ?? QueryQCIncomingSchema.parse({}));
    });
});

describe("IncomingDetailPage has no handover entry (remove-qc-handover AC2)", () => {
    // A received incoming with free GOOD: no coverage rule shows a Penyerahan RM card or its buttons any more.
    it.each(["LEGACY", "COUNT", "DIRECT"] as const)("a %s incoming shows no Penyerahan ke gudang card", (coverage_rule) => {
        incoming = { ...withLot(true), coverage_rule };
        Object.assign(incoming.items![0]!.lots[0]!, { hold_qty: 0, good_qty: 9, allocated_good_qty: 3, free_good_qty: 6 });
        renderDetail();
        expect(screen.queryByText("Penyerahan ke gudang")).toBeNull();
        expect(screen.queryByRole("button", { name: "Buat draft penyerahan" })).toBeNull();
        expect(screen.queryByText("Lihat daftar penyerahan")).toBeNull();
    });
});

describe("IncomingDetailPage linked to a shipment (AC14, AC24)", () => {
    const linked = (): ResponseQCIncomingDTO =>
        ({ ...arrival(), shipment: { slug: "ship-1", reference: "BL-001", po_slug: "po-tracking-1", eta_date: new Date("2026-12-12T00:00:00.000Z"), overdue_days: 3 } }) as unknown as ResponseQCIncomingDTO;
    const HINT = "Item dan dokumen diubah dari pengiriman di PO Tracking.";

    it("AC14: shows no Batalkan for an incoming linked to a shipment, even with the cancel permission", () => {
        incoming = linked();
        heldPermissions.add(PERMISSIONS.qc.incomingCancel);
        renderDetail();
        expect(screen.queryByRole("button", { name: /^Batal/ })).toBeNull();
    });

    // User decision 2026-12-19: QC does not need the PO Tracking hint, even with the tracking permission.
    it("shows no PO Tracking hint for an incoming linked to a shipment", () => {
        incoming = linked();
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        renderDetail();
        expect(screen.queryByText(HINT)).toBeNull();
        expect(screen.queryByText("Buka di PO Tracking")).toBeNull();
    });

    it("shows Dalam Perjalanan as the status of a linked awaiting incoming", () => {
        incoming = linked();
        renderDetail();
        expect(screen.getAllByText("Dalam Perjalanan").length).toBeGreaterThan(0);
    });

    it("keeps Batalkan for an incoming created before the release (no shipment) and shows no hint", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingCancel);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        renderDetail();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy();
        expect(screen.queryByText(HINT)).toBeNull();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
    });
});

// "Ubah Terima Fisik" on the Incoming page (final-decision ui.md → Incoming detail, change 2026-12-19).
const LOT_A = "LOT-202612-00019";
const LOT_B = "LOT-202612-00020";
const batchIncoming = (lots: readonly Record<string, unknown>[]) => ResponseQCIncomingSchema.parse(wireBatchIncoming(lots));
const grantReceive = () => receiveKeys().forEach((key) => heldPermissions.add(key));

// The mark of an internal SJ number and its replacement in Riwayat (final-decision BR67, BR71, AC95, AC96).
describe("IncomingDetailPage internal SJ number (AC95, AC96)", () => {
    const surat = () => within(screen.getByText("Surat Jalan", { selector: "p" }).parentElement!);
    const withSj = (fields: Record<string, unknown>): ResponseQCIncomingDTO => ({ ...withLot(false), delivery_note_date: "2026-12-22", ...fields }) as ResponseQCIncomingDTO;

    it("AC95 the Surat Jalan of SJ-2612-IMP-005 shows with Nomor internal", () => {
        incoming = withSj({ delivery_note_number: "SJ-2612-IMP-005", delivery_note_number_internal: true });
        renderDetail();
        expect(surat().getByText(`SJ-2612-IMP-005 · ${formatSjDate("2026-12-22")}`)).toBeDefined();
        expect(surat().getByText("Nomor internal")).toBeDefined();
    });

    it("AC95 SJ-01 shows no mark, also when it equals the internal number; the real number after a replacement shows none", () => {
        incoming = withSj({ delivery_note_number: "SJ-01", delivery_note_number_internal: false, internal_batch_number: "SJ-01" });
        const view = renderDetail();
        expect(surat().getByText(`SJ-01 · ${formatSjDate("2026-12-22")}`)).toBeDefined();
        expect(surat().queryByText("Nomor internal")).toBeNull();
        view.unmount();

        incoming = withSj({ delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21", delivery_note_number_internal: false });
        renderDetail();
        expect(surat().getByText(`SJ/XII/778 · ${formatSjDate("2026-12-21")}`)).toBeDefined();
        expect(surat().queryByText("Nomor internal")).toBeNull();
    });

    it("AC96 Riwayat shows SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026) with the account and the time", () => {
        const at = new Date("2026-12-23T02:00:00.000Z");
        incoming = withSj({
            delivery_note_number: "SJ/XII/778", delivery_note_date: "2026-12-21", delivery_note_number_internal: false,
            timeline: [{
                slug: "ev-sj", event_type: "INCOMING_UPDATED", lot_slug: null, actor_email: "gudang@example.com", created_at: at,
                sj_change: { from: "SJ-2612-IMP-005", from_date: "2026-12-22", to: "SJ/XII/778", to_date: "2026-12-21" },
            }],
        });
        renderDetail("Riwayat");
        // C11: the literal event of final-decision README.md:535, with the account and the time in Asia/Jakarta.
        const row = within(screen.getByText("Nomor SJ SJ-2612-IMP-005 (22/12/2026) → SJ/XII/778 (21/12/2026)").closest("li")!);
        expect(row.getByText("gudang@example.com · 23 Des 2026, 09.00 WIB")).toBeDefined();
    });
});

describe("IncomingDetailPage Ubah Terima Fisik (AC51, AC55, AC56)", () => {
    it("AC51 the Lot / Batch cell shows Batch belum diisi for an open lot without a batch, and the batch of a lot with one", () => {
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A), wireBatchLot("lot-b", LOT_B, { supplier_batch: "B-2411" })]);
        renderDetail();
        expect(within(screen.getByRole("row", { name: new RegExp(`^${LOT_A}`) })).getByText("Batch belum diisi")).toBeDefined();
        const withBatch = within(screen.getByRole("row", { name: new RegExp(`^${LOT_B}`) }));
        expect(withBatch.getByText("Batch B-2411")).toBeDefined();
        expect(withBatch.queryByText("Batch belum diisi")).toBeNull();
    });

    it.each([0, 1, 2])("AC51 hides Ubah Terima Fisik without receive key %i", (missing) => {
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A)]);
        receiveKeys().filter((_, index) => index !== missing).forEach((key) => heldPermissions.add(key));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Ubah Terima Fisik" })).toBeNull();
    });

    it("AC51 shows Ubah Terima Fisik in place of Terima Fisik with all three receive keys", () => {
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A)]);
        grantReceive();
        renderDetail();
        expect(screen.getByRole("button", { name: "Ubah Terima Fisik" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Terima Fisik" })).toBeNull();
    });

    it("AC56 with no open lot the page has no Ubah Terima Fisik", () => {
        incoming = batchIncoming([wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B-2411" })]);
        grantReceive();
        renderDetail();
        expect(screen.queryByRole("button", { name: "Ubah Terima Fisik" })).toBeNull();
    });

    it("AC56 an open sibling of a decided lot keeps Ubah Terima Fisik", () => {
        incoming = batchIncoming([wireDecidedLot("lot-b", LOT_B, { supplier_batch: "B-2411" }), wireBatchLot("lot-a", LOT_A)]);
        grantReceive();
        renderDetail();
        expect(screen.getByRole("button", { name: "Ubah Terima Fisik" })).toBeDefined();
    });

    it("AC55 Riwayat shows each batch change with the account and the time; a first batch shows - → B-2411", () => {
        const first = { slug: "bc-1", from: null, to: "B-2411", changed_by: "gudang@example.com", changed_at: "2026-12-18T03:00:00.000Z" };
        const second = { slug: "bc-2", from: "B-2411", to: "B-2412", changed_by: "gudang2@example.com", changed_at: "2026-12-19T04:30:00.000Z" };
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2412", batch_changes: [first, second] })]);
        renderDetail("Riwayat");
        expect(screen.getByText(`Batch supplier - → B-2411 · gudang@example.com · ${formatAuditTime(new Date(first.changed_at))}`)).toBeDefined();
        expect(screen.getByText(`Batch supplier B-2411 → B-2412 · gudang2@example.com · ${formatAuditTime(new Date(second.changed_at))}`)).toBeDefined();
    });

    // FE1-06: I17 allows inner spaces, so "B  1 → B 1" is a real change; HTML must not collapse it.
    it("keeps the inner spaces of a batch in Riwayat and in the Lot / Batch cell", () => {
        const change = { slug: "bc-1", from: "B  1", to: "B 1", changed_by: "gudang@example.com", changed_at: "2026-12-19T04:30:00.000Z" };
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B 1", batch_changes: [change] })]);
        renderDetail("Riwayat");
        const exact = { normalizer: (text: string) => text };
        const row = screen.getByText(`Batch supplier B  1 → B 1 · gudang@example.com · ${formatAuditTime(new Date(change.changed_at))}`, exact);
        expect(row.className).toContain("whitespace-pre-wrap");
        cleanup();

        renderDetail();
        const cell = within(screen.getByRole("row", { name: new RegExp(`^${LOT_A}`) }));
        expect(cell.getByText("Batch B 1", exact).className).toContain("whitespace-pre-wrap");
    });
});

// final-decision BR60, BR62: the internal batch number shows with the mark "Tanpa batch supplier" on the detail and in Riwayat.
describe("IncomingDetailPage internal batch number (BR60, AC83, AC84, AC86)", () => {
    const INTERNAL = { supplier_batch: "SJ-2612-IMP-001", supplier_batch_internal: true };
    const released = wireDecision("qcd-1", { result: "RELEASED", good_qty: 0, reject_qty: 0 });

    it("AC83 the Lot / Batch cell shows SJ-2612-IMP-001 with Tanpa batch supplier, and a supplier batch shows as before", () => {
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, INTERNAL), wireBatchLot("lot-b", LOT_B, { supplier_batch: "B-2411", supplier_batch_internal: false })]);
        renderDetail();
        const marked = within(screen.getByRole("row", { name: new RegExp(`^${LOT_A}`) }));
        expect(marked.getByText("Batch SJ-2612-IMP-001")).toBeDefined();
        expect(marked.getByText("Tanpa batch supplier")).toBeDefined();
        expect(marked.queryByText("Batch belum diisi")).toBeNull();
        const plain = within(screen.getByRole("row", { name: new RegExp(`^${LOT_B}`) }));
        expect(plain.getByText("Batch B-2411")).toBeDefined();
        expect(plain.queryByText("Tanpa batch supplier")).toBeNull();
    });

    it("AC83 the step Keputusan Akhir of a ready marked lot waits for the release and never says Batch supplier belum diisi", () => {
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, { ...INTERNAL, counted_at: "2026-12-18T03:00:00.000Z", decisions: [released] })]);
        renderDetail();
        const steps = within(screen.getByRole("list", { name: `Pekerjaan ${LOT_A}` }));
        expect(steps.getByText("Menunggu keputusan rilis")).toBeDefined();
        expect(screen.queryByText("Batch supplier belum diisi")).toBeNull();
    });

    it("AC84 Riwayat shows Batch supplier - → SJ-2612-IMP-002 (Tanpa batch supplier)", () => {
        const change = { slug: "bc-1", from: null, to: "SJ-2612-IMP-002", from_internal: false, to_internal: true, changed_by: "gudang@example.com", changed_at: "2026-12-18T03:00:00.000Z" };
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: "SJ-2612-IMP-002", supplier_batch_internal: true, batch_changes: [change] })]);
        renderDetail("Riwayat");
        expect(screen.getByText(`Batch supplier - → SJ-2612-IMP-002 (Tanpa batch supplier) · gudang@example.com · ${formatAuditTime(new Date(change.changed_at))}`)).toBeDefined();
    });

    it("AC86 Riwayat shows Batch supplier SJ-2612-IMP-001 (Tanpa batch supplier) → B-2413", () => {
        const change = { slug: "bc-1", from: "SJ-2612-IMP-001", to: "B-2413", from_internal: true, to_internal: false, changed_by: "gudang@example.com", changed_at: "2026-12-19T04:30:00.000Z" };
        incoming = batchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2413", batch_changes: [change] })]);
        renderDetail("Riwayat");
        expect(screen.getByText(`Batch supplier SJ-2612-IMP-001 (Tanpa batch supplier) → B-2413 · gudang@example.com · ${formatAuditTime(new Date(change.changed_at))}`)).toBeDefined();
    });
});

// Page cases with the real dialog and the real attempt hook; the service is spied (FS12, DS-M07, N12).
describe("IncomingDetailPage Ubah Terima Fisik save outcome (FS12, N12)", () => {
    const open = batchIncoming([wireBatchLot("lot-a", LOT_A, { counted_at: "2026-12-18T03:00:00.000Z" })]);
    // Periksa Data finds the lot decided: no lot is open any more, so the button is gone (ui.md Elements).
    const closed = batchIncoming([wireDecidedLot("lot-a", LOT_A, { supplier_batch: "B-2412" })]);
    const body = { lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch: "B-2412" }] };
    const lost = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
    const uncertainTitle = "Status penyimpanan belum pasti";
    // One notice for every save of the dialog: the SJ number, the batches, or both (T14).
    const savedNotice = "Perubahan Terima Fisik tersimpan. Data terbaru gagal dimuat.";

    const pageView = (start = open) => {
        realDetail = true;
        incoming = start;
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        grantReceive();
        heldPermissions.add(PERMISSIONS.qc.issueWrite);
        const store = signInWith([...heldPermissions]);
        const read = vi.spyOn(incomingService, "detail").mockResolvedValue(start);
        const save = vi.spyOn(incomingService, "updateSupplierBatches");
        const toasts: unknown[] = [];
        store.sub(notificationAtom, () => toasts.push(store.get(notificationAtom)));
        const { wrapper } = setupQueryClient();
        render(<Provider store={store}><IncomingDetailPage slug="inc-1" /></Provider>, { wrapper });
        return { read, save, toasts };
    };
    const batchDialog = () => within(screen.getByRole("dialog", { name: "Ubah Terima Fisik" }));
    const batchField = () => batchDialog().getByRole<HTMLInputElement>("textbox", { name: `Batch supplier ${LOT_A}` });
    const saveBatch = async () => {
        fireEvent.click(await screen.findByRole("button", { name: "Ubah Terima Fisik" }));
        fireEvent.change(batchField(), { target: { value: "B-2412" } });
        fireEvent.click(batchDialog().getByRole("button", { name: "Simpan" }));
    };
    const pageAlert = () => within(screen.getByText(uncertainTitle).closest("[role=alert]") as HTMLElement);
    // A modal dialog takes the page out of the accessibility tree, so the page button is found by its text.
    const issueButton = () => screen.getByText("Keluarkan Barang").closest("button") as HTMLButtonElement;
    const closeUncertain = async () => {
        await batchDialog().findByText(uncertainTitle);
        fireEvent.click(batchDialog().getByRole("button", { name: "Tutup" }));
        await leaveUnknown();
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
    };

    afterEach(() => {
        realDetail = false;
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("closes while the outcome is unknown, reopens read-only, and resends with the same key and body", async () => {
        const { save } = pageView();
        save.mockRejectedValueOnce(lost()).mockResolvedValueOnce(open);
        await saveBatch();
        await closeUncertain();

        expect(pageAlert().getByRole("button", { name: "Periksa Data" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Kirim Ulang" })).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Ubah Terima Fisik" }));
        expect(batchField().value).toBe("B-2412");
        expect(batchField().matches(":disabled")).toBe(true);
        fireEvent.click(batchDialog().getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
        const [first, second] = save.mock.calls;
        expect(first?.[1]).toEqual(body);
        expect(second?.[1]).toEqual(body);
        expect(first?.[2]).toMatch(UUID);
        expect(second?.[2]).toBe(first?.[2]);
    });

    // FE1-04: the page keeps its data through a failed read while the 409 waits for "Muat Ulang" (L472).
    it("a 409 and a failed Muat Ulang keep the dialog, its Alert, and the typed batch", async () => {
        const { read, save } = pageView();
        save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
        await saveBatch();
        const stale = "Data sudah diubah. Muat ulang untuk melihat data terbaru.";
        await batchDialog().findByText(stale);

        read.mockClear();
        read.mockRejectedValue(new TypeError("Failed to fetch"));
        fireEvent.click(batchDialog().getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(read).toHaveBeenCalled());
        await waitFor(() => expect(batchField().matches(":disabled")).toBe(false));
        expect(batchField().value).toBe("B-2412");
        expect(batchDialog().getByText(stale)).toBeDefined();
    });

    // F3 (r2): the open dialog outlives a temporary read failure, apart from the attempt and the 409 message (L472).
    it("a duplicate refusal after a failed Muat Ulang keeps the dialog, the entries, and the field message", async () => {
        const two = batchIncoming([wireBatchLot("lot-a", LOT_A, { supplier_batch: "B-2411" }), wireBatchLot("lot-b", LOT_B)]);
        const { read, save } = pageView(two);
        const fieldOf = (lotCode: string) => batchDialog().getByRole<HTMLInputElement>("textbox", { name: `Batch supplier ${lotCode}` });
        const duplicate = "Item PO dan batch supplier tidak boleh duplikat";
        save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }))
            .mockRejectedValueOnce(new ApiClientError(400, duplicate, {
                code: "QC_SUPPLIER_BATCH_DUPLICATE", details: [{ path: "lots.0.supplier_batch", message: duplicate }],
            }));
        fireEvent.click(await screen.findByRole("button", { name: "Ubah Terima Fisik" }));
        fireEvent.change(fieldOf(LOT_A), { target: { value: "B-2413" } });
        fireEvent.click(batchDialog().getByRole("button", { name: "Simpan" }));
        await batchDialog().findByText("Data sudah diubah. Muat ulang untuk melihat data terbaru.");
        read.mockClear();
        read.mockRejectedValue(new TypeError("Failed to fetch"));
        fireEvent.click(batchDialog().getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(read).toHaveBeenCalled());
        await waitFor(() => expect(fieldOf(LOT_A).matches(":disabled")).toBe(false));

        fireEvent.change(fieldOf(LOT_A), { target: { value: "B-2411" } });
        fireEvent.change(fieldOf(LOT_B), { target: { value: "B-2411" } });
        fireEvent.click(batchDialog().getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(save).toHaveBeenCalledTimes(2));

        await waitFor(() => {
            const id = fieldOf(LOT_B).getAttribute("aria-describedby");
            expect(id ? document.getElementById(id)?.textContent : undefined).toBe(duplicate);
        });
        expect(fieldOf(LOT_B).value).toBe("B-2411");
        expect(save.mock.calls[1]?.[1]).toEqual({ lots: [{ lot_slug: "lot-b", expected_supplier_batch: null, supplier_batch: "B-2411" }] });
    });

    // F4 (r2): a terminal hide ends the 409 warning with the dialog; an attempt with an unknown result is not touched.
    it("a 409, a Muat Ulang with 403, and a read with 200: the reopened dialog has no 409 warning", async () => {
        const { read, save } = pageView();
        save.mockRejectedValueOnce(new ApiClientError(409, "Data berubah", { code: "STALE_VERSION" }));
        await saveBatch();
        const stale = "Data sudah diubah. Muat ulang untuk melihat data terbaru.";
        await batchDialog().findByText(stale);

        read.mockRejectedValue(new ApiClientError(403, "Akses ditolak", { code: "FORBIDDEN" }));
        fireEvent.click(batchDialog().getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
        expect(screen.queryByRole("button", { name: "Ubah Terima Fisik" })).toBeNull();

        read.mockResolvedValue(open);
        fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
        fireEvent.click(await screen.findByRole("button", { name: "Ubah Terima Fisik" }));

        expect(batchDialog().queryByText(stale)).toBeNull();
        expect(batchField().value).toBe("");
    });

    it("a save shows one toast and no notice", async () => {
        const { save, toasts } = pageView();
        save.mockResolvedValueOnce(open);
        await saveBatch();

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
        await waitFor(() => expect(toasts).toEqual([{ title: "Batch supplier tersimpan", message: "" }]));
        expect(screen.queryByText(savedNotice)).toBeNull();
        expect(screen.queryByText(uncertainTitle)).toBeNull();
    });

    it("a save whose refresh fails shows the notice with Muat Ulang", async () => {
        const { read, save, toasts } = pageView();
        await screen.findByRole("button", { name: "Ubah Terima Fisik" });
        read.mockRejectedValue(new TypeError("Failed to fetch"));
        save.mockResolvedValueOnce(open);
        await saveBatch();

        const notice = await screen.findByText(savedNotice);
        expect(within(notice.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Muat Ulang" })).toBeDefined();
        expect(toasts).toEqual([{ title: "Batch supplier tersimpan", message: "" }]);

        // A successful read ends the notice.
        read.mockResolvedValue(open);
        fireEvent.click(within(notice.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Muat Ulang" }));
        await waitFor(() => expect(screen.queryByText(savedNotice)).toBeNull());
    });

    it("N12 a lost answer: Periksa Data finds no open lot, the button is gone, the Alert keeps Periksa Data and Kirim Ulang, other writes stay locked, and Kirim Ulang sends the first key and body until the result is sure", async () => {
        const { read, save, toasts } = pageView();
        save.mockRejectedValueOnce(lost()).mockRejectedValueOnce(lost()).mockResolvedValueOnce(closed);
        await saveBatch();
        await closeUncertain();
        expect(issueButton().disabled).toBe(true);

        read.mockResolvedValue(closed);
        fireEvent.click(pageAlert().getByRole("button", { name: "Periksa Data" }));
        await waitFor(() => expect(screen.queryByRole("button", { name: "Ubah Terima Fisik" })).toBeNull());
        expect(pageAlert().getByRole("button", { name: "Periksa Data" })).toBeDefined();
        expect(issueButton().disabled).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "Kirim Ulang" }));
        await batchDialog().findByText(uncertainTitle);
        expect(issueButton().disabled).toBe(true);
        fireEvent.click(batchDialog().getByRole("button", { name: "Kirim Ulang" }));

        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Ubah Terima Fisik" })).toBeNull());
        expect(save.mock.calls.map(([, sent]) => sent)).toEqual([body, body, body]);
        expect(new Set(save.mock.calls.map(([, , key]) => key)).size).toBe(1);
        await waitFor(() => expect(screen.queryByText(uncertainTitle)).toBeNull());
        expect(issueButton().disabled).toBe(false);
        expect(toasts).toEqual([{ title: "Batch supplier tersimpan", message: "" }]);
    });
});

// qc/category-scope AC10, AC11: a QC-only user (QC category key, no Purchase key) works the Incoming; the PO number is not a link.
describe("IncomingDetailPage QC category scope (AC10, AC11)", () => {
    const poLink = () => document.querySelector('a[data-to="/purchase/po/$slug"]');

    it("AC11: with the QC category key and no Purchase key, Pratinjau and Unduh of the Packing List show", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail("Dokumen");

        expect(screen.getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Unduh Packing List SJ-001" })).toBeDefined();
    });

    it("AC10: the PO number is plain text without the Purchase read key", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail();

        expect(poLink()).toBeNull();
        expect(screen.getByText(incoming.po.po_number ?? "—")).toBeDefined();
    });

    it("QC staff without the Purchase receive key sees no Batal", () => {
        incoming = { ...arrival(), shipment: null };
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(PERMISSIONS.qc.incomingCancel);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail();

        expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
    });

    it("QC receiver with both keys sees Batal", () => {
        incoming = { ...arrival(), shipment: null };
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(PERMISSIONS.qc.incomingCancel);
        heldPermissions.add(qcCategoryRead(incoming.po.category));
        heldPermissions.add(poPermission(incoming.po.category, "receive"));

        renderDetail();

        expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy();
    });

    it("AC10: the PO number is a link with the Purchase read key", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);

        renderDetail();

        expect(poLink()).not.toBeNull();
    });

    it("hides the Packing List preview and download with the Purchase read key only", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(PERMISSIONS.purchase.localRead);

        renderDetail("Dokumen");

        expect(screen.queryByRole("button", { name: "Lihat Packing List SJ-001" })).toBeNull();
        expect(screen.queryByRole("button", { name: "Unduh Packing List SJ-001" })).toBeNull();
    });

    it("prints a lot with the QC category key and no Purchase key", () => {
        incoming = withLot(false);
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(qcCategoryRead(incoming.po.category));

        renderDetail();

        expect(screen.getByRole("button", { name: "Cetak Penerimaan Barang" })).toBeDefined();
    });
});
