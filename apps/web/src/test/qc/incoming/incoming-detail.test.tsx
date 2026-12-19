/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryQCIncomingSchema, type QueryQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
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
vi.mock("@/features/qc/incoming/use.incoming", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/qc/incoming/use.incoming")>()),
    useIncomingDetail: () => ({ data: incoming, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
    useIncomingCorrect: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { PERMISSIONS } from "@/shared/permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { plainDecision, wireIncoming } from "../qc.fixtures";
import { setupQueryClient } from "../qc.render";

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
        slug: "item-1", po_item_slug: "po-item-1", rm: { slug: "rm-1", code: "RM1", name: "Bahan A", uom: "KG" },
        sj_qty: 10, allocated_qty: 10, received_qty: 10, accepted_qty: 10, difference_qty: 0,
        lots: [{
            slug: "lot-1", lot_code: "LOT-001", version: 2, supplier_batch: null, received_qty: 10, accepted_qty: 10,
            counted_at: counted ? "2026-10-17T11:00:00.000Z" : null, hold_qty: counted ? 10 : 0, good_qty: 0, reject_qty: 0,
            allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0,
            counts: counted ? [{
                slug: "count-1", matches_sj: false, expected_qty: 10, previous_qty: 10, actual_qty: 9, delta_qty: -1,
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
        heldPermissions.add(poPermission(incoming.po.category, "read"));

        renderDetail("Dokumen");

        expect(screen.getByRole("button", { name: "Tambah Lampiran" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Lihat Packing List SJ-001" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Aksi lainnya Packing List SJ-001" })).toBeDefined();
    });

    it("with the category read key but without the create key: Unduh shows, Tambah Lampiran and Hapus stay hidden", () => {
        incoming = arrival();
        heldPermissions.add(PERMISSIONS.qc.incomingRead);
        heldPermissions.add(poPermission(incoming.po.category, "read"));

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
        heldPermissions.add(poPermission(incoming.po.category, "read"));
    };
    const gateOf = (button: HTMLElement) => JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;

    it("gates Tambah Lampiran and Hapus on the QC create key together with the category read key", () => {
        incoming = arrival();
        grantAll();

        renderDetail("Dokumen");

        const expected = [PERMISSIONS.qc.incomingCreate, poPermission(incoming.po.category, "read")];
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
const countKeys = () => [PERMISSIONS.qc.incomingCount, poPermission(incoming.po.category, "read"), poPermission(incoming.po.category, "receive")];
const grantCount = (without?: string) => countKeys().filter((key) => key !== without).forEach((key) => heldPermissions.add(key));

/** Every key of Terima Fisik (ui.md → Permission matrix). The server checks the same three. */
const receiveKeys = () => [PERMISSIONS.qc.incomingReceive, poPermission(incoming.po.category, "read"), poPermission(incoming.po.category, "receive")];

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
    const printKeys = () => [PERMISSIONS.qc.incomingRead, poPermission(incoming.po.category, "read")];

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
        heldPermissions.add(poPermission(incoming.po.category, "read"));
        renderDetail();
        expect(screen.getByRole("button", { name: "Cek Kualitas" })).toBeDefined();
    });
});

describe("IncomingDetailPage correction dialogs", () => {
    const grantCorrection = () => {
        heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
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
        else heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
        renderDetail("Riwayat");

        const label = kind === "RECEIVE" ? "penerimaan lot LOT-001" : "keputusan lot LOT-001";
        const button = screen.getByRole("button", { name: new RegExp(`^Koreksi ${label}`) });
        const gate = JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;
        expect(gate?.allOf).toEqual(kind === "RECEIVE"
            ? [PERMISSIONS.qc.incomingCorrect, poPermission(incoming.po.category, "reverse")]
            : [PERMISSIONS.qc.incomingCorrect]);
        fireEvent.click(button);

        expect(screen.getByRole("alertdialog", { name: "Koreksi Transaksi Lot" })).toBeDefined();
        expect(screen.getByLabelText("Alasan")).toBeDefined();
        expect(screen.queryByRole("dialog", { name: "Koreksi Hitung" })).toBeNull();
    });
});

describe("IncomingDetailPage SJ before the receive (AC5)", () => {
    it("AC5: shows - for the SJ number and the SJ date, without a receive hint", () => {
        incoming = { ...arrival(), sj_number: null, sj_date: null };
        renderDetail();

        expect(screen.getByText("- · -")).toBeTruthy();
        expect(screen.queryByText("Diisi gudang saat Terima Fisik")).toBeNull();
    });
});

describe("Incoming detail navigation", () => {
    it.each([true, false])("T23.7 Riwayat renders the decision snapshot (stored: %s)", (stored) => {
        incoming = withLot(true);
        const item = incoming.items![0]!;
        item.rm.uom = "PCS";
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
        incoming.items![0]!.rm.uom = "PCS";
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
        heldPermissions.add(poPermission(incoming.po.category, "read"));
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
        heldPermissions.add(poPermission(incoming.po.category, "read"));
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
        renderDetail();
        expect(screen.getByRole("button", { name: "Batalkan" })).toBeTruthy();
        expect(screen.queryByText(HINT)).toBeNull();
        expect(screen.queryByText("Dalam Perjalanan")).toBeNull();
    });
});
