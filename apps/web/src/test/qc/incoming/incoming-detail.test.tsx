/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const heldPermissions = new Set<string>();
const { correctCountMock } = vi.hoisted(() => ({ correctCountMock: vi.fn() }));
let incoming: ResponseQCIncomingDTO;

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to, search, params }: { children: ReactNode; to?: string; search?: unknown; params?: unknown }) => <a data-to={to} data-search={JSON.stringify(search)} data-params={JSON.stringify(params)}>{children}</a>,
    useNavigate: () => vi.fn(),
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
    useIncomingCorrect: () => ({ mutateAsync: correctCountMock, isPending: false }),
}));

import { IncomingDetailPage } from "@/features/qc/incoming/components/incoming-detail";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { wireIncoming } from "../qc.fixtures";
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
            allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
            counts: counted ? [{
                slug: "count-1", matches_sj: false, expected_qty: 10, previous_qty: 10, actual_qty: 9, delta_qty: -1,
                reason: "Hitung awal", occurred_on: "2026-10-17", created_by: "qc@example.com",
                created_at: new Date("2026-10-17T11:00:00.000Z"), reversed: false,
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
    correctCountMock.mockReset();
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

describe("IncomingDetailPage count and decision actions", () => {
    it("hides Hitung Kuantitas when every lot is counted", () => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Hitung Kuantitas" })).toBeNull();
    });

    it("shows Hitung Kuantitas with an uncounted lot and count plus receive keys", () => {
        incoming = withLot(false);
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        renderDetail();
        expect(screen.getByRole("button", { name: "Hitung Kuantitas" })).toBeDefined();
    });

    it("hides Hitung Kuantitas when the only uncounted lot has a RECEIVE correction", () => {
        incoming = withLot(false, true);
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        renderDetail();
        expect(screen.queryByRole("button", { name: "Hitung Kuantitas" })).toBeNull();
    });

    it("requires the PO category read key before showing Keputusan Kualitas", () => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        renderDetail();
        expect(screen.queryByRole("button", { name: "Keputusan Kualitas" })).toBeNull();
    });

    it("shows Keputusan Kualitas with decide and PO category read keys", () => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(poPermission(incoming.po.category, "read"));
        renderDetail();
        expect(screen.getByRole("button", { name: "Keputusan Kualitas" })).toBeDefined();
    });
});

describe("IncomingDetailPage correction dialogs", () => {
    const grantCorrection = () => {
        heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
        heldPermissions.add(poPermission(incoming.po.category, "reverse"));
    };
    const grantCountCorrection = () => {
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
    };

    it("opens Koreksi Hitung with no result selected and the previous count", () => {
        incoming = withLot(true);
        grantCountCorrection();
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));

        expect(screen.getByRole("dialog", { name: "Koreksi Hitung" })).toBeDefined();
        expect(screen.getByText(/Hitung sebelumnya/).textContent).toContain("9");
        expect(screen.getByRole("radio", { name: "Sesuai SJ" }).getAttribute("data-state")).toBe("off");
        expect(screen.getByRole("radio", { name: "Ada Selisih" }).getAttribute("data-state")).toBe("off");
    });

    it("shows Koreksi Hitung with count and PO category receive permissions, without QC correct", () => {
        incoming = withLot(true);
        grantCountCorrection();
        renderDetail("Riwayat");

        const button = screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ });
        const gate = JSON.parse(button.closest("[data-can]")?.getAttribute("data-can") ?? "null") as { allOf?: string[] } | null;
        expect(gate?.allOf).toEqual([PERMISSIONS.qc.incomingCount, poPermission(incoming.po.category, "receive")]);
        expect(heldPermissions.has(PERMISSIONS.qc.incomingCorrect)).toBe(false);
    });

    it.each(["count permission", "PO receive permission"] as const)("hides Koreksi Hitung without %s", (missing) => {
        incoming = withLot(true);
        heldPermissions.add(PERMISSIONS.qc.incomingCorrect);
        if (missing === "count permission") heldPermissions.add(poPermission(incoming.po.category, "receive"));
        else heldPermissions.add(PERMISSIONS.qc.incomingCount);
        renderDetail("Riwayat");
        expect(screen.queryByRole("button", { name: /^Koreksi hitung lot LOT-001/ })).toBeNull();
    });

    it("maps a 422 over-receipt error to the field in Koreksi Hitung", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        correctCountMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            details: [{ path: "count_items.0.over_receipt_reason", message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
        }));
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Lebih" }), { target: { value: "1" } });
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Hitung ulang" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        expect(await screen.findByText("Alasan kelebihan terhadap sisa PO wajib diisi")).toBeDefined();
    });

    it("reveals an over-receipt field after a 422 when it was hidden", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        correctCountMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
            details: [{ path: "count_items.0.over_receipt_reason", message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
        }));
        correctCountMock.mockResolvedValueOnce({});
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurang" }), { target: { value: "1" } });
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Hitung ulang" } });
        expect(screen.queryByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        expect(await screen.findByText("Alasan kelebihan terhadap sisa PO wajib diisi")).toBeDefined();
        expect(screen.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeDefined();
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ }), { target: { value: "Sisa PO disetujui" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));
        await waitFor(() => expect(correctCountMock.mock.calls).toHaveLength(2));
        expect(correctCountMock.mock.calls[1]![0]).toMatchObject({
            count_items: [{ lot_slug: "lot-1", actual_qty: 9, over_receipt_reason: "Sisa PO disetujui" }],
        });
    });

    it.each([
        { previous: 30, counted: 27, replacement: 28, visible: false },
        { previous: 30, counted: 32, replacement: 31, visible: true },
    ])("uses pre-count quantity for the over-receipt bound: $counted to $replacement", async ({ previous, counted, replacement, visible }) => {
        incoming = withLot(true);
        const lot = incoming.items![0]!.lots[0]!;
        incoming.items![0]!.received_qty = previous;
        incoming.items![0]!.sj_qty = previous;
        lot.accepted_qty = counted;
        lot.received_qty = previous;
        lot.counts[0]!.previous_qty = previous;
        lot.counts[0]!.actual_qty = counted;
        grantCountCorrection();
        correctCountMock.mockResolvedValueOnce({});
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        const differenceField = replacement < previous ? "Kurang" : "Lebih";
        fireEvent.change(screen.getByRole("spinbutton", { name: differenceField }), { target: { value: String(Math.abs(replacement - previous)) } });
        expect(screen.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === `Jumlah akhir ${replacement} KG`)).toBeDefined();
        if (visible) {
            fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Koreksi hitung" } });
            fireEvent.change(screen.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ }), { target: { value: "Sisa PO disetujui" } });
            fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));
            await waitFor(() => expect(correctCountMock.mock.calls[0]![0]).toMatchObject({
                count_items: [{ actual_qty: replacement, over_receipt_reason: "Sisa PO disetujui" }],
            }));
        } else expect(screen.queryByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeNull();
    });

    it("sends the complete trimmed COUNT correction request body", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        correctCountMock.mockResolvedValueOnce({});
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurang" }), { target: { value: "1" } });
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "  Hitung ulang  " } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        await waitFor(() => expect(correctCountMock.mock.calls).toEqual([[
            {
                expected_version: incoming.version,
                expected_po_version: incoming.po.version,
                correction_kind: "COUNT",
                source_event_slug: "count-1",
                reason: "Hitung ulang",
                count_items: [{ lot_slug: "lot-1", expected_lot_version: 2, matches_sj: false, actual_qty: 9, reason: "Hitung ulang" }],
            },
        ]]));
    });

    it("requires Alasan koreksi and sends no request when it is blank", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurang" }), { target: { value: "1" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        expect(await screen.findByText("Alasan koreksi wajib diisi")).toBeDefined();
        expect(correctCountMock).not.toHaveBeenCalled();
    });

    it("uses the reloaded lot version when retrying after a 409", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        correctCountMock.mockRejectedValueOnce(new ApiClientError(409, "Versi berubah"));
        correctCountMock.mockResolvedValueOnce({});
        const result = renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurang" }), { target: { value: "1" } });
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Hitung ulang" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));
        await waitFor(() => expect(correctCountMock).toHaveBeenCalledTimes(1));

        incoming = { ...incoming, version: incoming.version + 1, po: { ...incoming.po, version: incoming.po.version + 1 }, items: incoming.items!.map((item) => ({ ...item, lots: item.lots.map((lot) => ({ ...lot, version: lot.version + 1 })) })) };
        result.rerender(<IncomingDetailPage slug="inc-1" />);
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        await waitFor(() => expect(correctCountMock.mock.calls).toHaveLength(2));
        expect(correctCountMock.mock.calls[1]![0]).toMatchObject({
            expected_version: incoming.version,
            expected_po_version: incoming.po.version,
            count_items: [{ expected_lot_version: incoming.items![0]!.lots[0]!.version }],
        });
    });

    it("shows a root message and blocks submit when the source count is reversed", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        const result = renderDetail("Riwayat");
        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));

        act(() => {
            incoming.items![0]!.lots[0]!.counts[0]!.reversed = true;
            result.rerender(<IncomingDetailPage slug="inc-1" />);
        });

        expect(await screen.findByText("Hitung sumber tidak tersedia atau sudah dikoreksi.")).toBeDefined();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));
        expect(correctCountMock).not.toHaveBeenCalled();
    });

    it("does not flash the source-unavailable message when the save reverses the source count", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        let result: ReturnType<typeof renderDetail> | undefined;
        const flashed: boolean[] = [];
        correctCountMock.mockImplementationOnce(async () => {
            // The detail refetch marks the source count reversed before the mutation promise resolves.
            await act(async () => {
                incoming.items![0]!.lots[0]!.counts[0]!.reversed = true;
                result?.rerender(<IncomingDetailPage slug="inc-1" />);
            });
            flashed.push(screen.queryByText("Hitung sumber tidak tersedia atau sudah dikoreksi.") !== null);
            return {};
        });
        result = renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Kurang" }), { target: { value: "1" } });
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Hitung ulang" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        await waitFor(() => expect(flashed).toEqual([false]));
        expect(screen.queryByText("Hitung sumber tidak tersedia atau sudah dikoreksi.")).toBeNull();
    });

    it("asks for a correction result with a one-lot message when no choice is made", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.change(screen.getByRole("textbox", { name: /Alasan koreksi/ }), { target: { value: "Hitung ulang" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan Koreksi" }));

        expect(await screen.findByText("Pilih hasil koreksi hitung")).toBeDefined();
        expect(screen.queryByText(/minimal satu lot/)).toBeNull();
        expect(correctCountMock).not.toHaveBeenCalled();
    });

    it("marks the over-receipt reason required when it shows", async () => {
        incoming = withLot(true);
        grantCountCorrection();
        renderDetail("Riwayat");

        fireEvent.click(screen.getByRole("button", { name: /^Koreksi hitung lot LOT-001/ }));
        fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
        fireEvent.change(screen.getByRole("spinbutton", { name: "Lebih" }), { target: { value: "50" } });

        const field = await screen.findByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ });
        expect(field.hasAttribute("required")).toBe(true);
    });

    it.each(["RECEIVE", "DECISION"] as const)("keeps the reason dialog for %s corrections", (kind) => {
        incoming = withLot(true);
        if (kind === "DECISION") {
            incoming.items![0]!.lots[0]!.decisions = [{
                slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null,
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
    it("AC5: shows - for the SJ number and the SJ date, with the receive hint", () => {
        incoming = { ...arrival(), sj_number: null, sj_date: null };
        renderDetail();

        expect(screen.getByText("- · -")).toBeTruthy();
        expect(screen.getByText("Diisi gudang saat Terima Fisik")).toBeTruthy();
    });
});

describe("Incoming detail navigation and handover", () => {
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
            slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null, reversed: false,
            occurred_on: "2026-12-05", created_at: new Date("2026-12-05T02:00:00Z"), created_by: "qc@example.com",
            ...(stored && { sampling_plan: plan }),
        }];
        renderDetail("Riwayat");
        const line = screen.getByText(/^Keputusan .*GOOD/).textContent;
        expect(line).toBe("Keputusan 05 Des 2026: GOOD 9 PCS · REJECT 0 PCS · qc@example.com" +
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
            slug: "decision-1", good_qty: 9, reject_qty: 0, reason: null, notes: null, reversed: false,
            occurred_on: "2026-12-05", created_at: new Date("2026-12-05T02:00:00Z"), created_by: "qc@example.com", sampling_plan,
        }];
        renderDetail("Riwayat");
        return screen.getByText(/^Keputusan .*GOOD/);
    }
    const head = "Keputusan 05 Des 2026: GOOD 9 PCS · REJECT 0 PCS · qc@example.com · Sampel 80 pcs · Ac 2 / Re 3 · ";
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
        first.counts[0]!.expected_qty = 12;
        heldPermissions.add(PERMISSIONS.qc.incomingCount);
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(poPermission(incoming.po.category, "receive"));
        heldPermissions.add(poPermission(incoming.po.category, "read"));
        renderDetail();
        const recorded = within(screen.getByRole("row", { name: /LOT-001/ }));
        expect(recorded.getByText("12 KG")).toBeDefined();
        expect(recorded.getByText("9 KG")).toBeDefined();
        expect(recorded.getByText("-3 KG")).toBeDefined();
        expect(recorded.getByText("Acuan tersimpan")).toBeDefined();
        expect(screen.getByText("Belum dihitung")).toBeDefined();
        expect(screen.getByText("Menunggu pinjaman")).toBeDefined();
        expect(screen.getByRole("button", { name: "Hitung Kuantitas" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Keputusan Kualitas" })).toBeDefined();
    });

    it("leads a quality inspector to the counted lot when another lot still needs a count", () => {
        incoming = withLot(true);
        const item = incoming.items![0]!;
        item.lots.push({ ...withLot(false).items![0]!.lots[0]!, slug: "lot-2", lot_code: "LOT-002" });
        heldPermissions.add(PERMISSIONS.qc.incomingDecide);
        heldPermissions.add(poPermission(incoming.po.category, "read"));
        renderDetail();
        expect(screen.getByRole("heading", { name: "Tentukan jumlah GOOD dan REJECT" })).toBeDefined();
        expect(screen.getByRole("button", { name: "Keputusan Kualitas" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Hitung Kuantitas" })).toBeNull();
    });

    it("describes a pending count to a reader who cannot record one", () => {
        incoming = withLot(false);
        renderDetail();
        expect(screen.getByRole("heading", { name: "Menunggu penghitungan fisik" })).toBeDefined();
        expect(screen.queryByRole("button", { name: "Hitung Kuantitas" })).toBeNull();
    });

    it.each([undefined, QueryQCIncomingSchema.parse({ search: "SJ-71", page: 3, status: "QUANTITY_CHECK" })])("restores the originating queue or the default on direct entry", (query) => {
        incoming = withLot(false);
        renderDetail(undefined, query);
        const link = screen.getByText("Kembali ke daftar Incoming").closest("a");
        expect(JSON.parse(link!.dataset.search!)).toEqual(query ?? QueryQCIncomingSchema.parse({}));
    });

    it.each([[false, false], [true, false], [true, true]])("offers free GOOD according to the handover grants (read %s, write %s)", (read, write) => {
        incoming = withLot(true);
        const lot = incoming.items![0]!.lots[0]!;
        Object.assign(lot, { hold_qty: 0, good_qty: 9, allocated_good_qty: 3, free_good_qty: 6 });
        if (read) heldPermissions.add(PERMISSIONS.qc.handoverRead);
        if (write) heldPermissions.add(PERMISSIONS.qc.handoverWrite);
        renderDetail();
        expect(screen.getByText("6 KG")).toBeDefined();
        expect(Boolean(screen.queryByRole("button", { name: "Buat draft penyerahan" }))).toBe(read && write);
        expect(Boolean(screen.queryByText("Lihat daftar penyerahan"))).toBe(read && !write);
    });
});

describe("IncomingDetailPage Penyerahan RM by coverage rule (BR15)", () => {
    // A received incoming with free GOOD and both handover grants: the only thing that decides the entry is the rule.
    const withFreeGood = (coverage_rule: "LEGACY" | "COUNT" | "DIRECT"): ResponseQCIncomingDTO => {
        const next = { ...withLot(true), coverage_rule };
        Object.assign(next.items![0]!.lots[0]!, { hold_qty: 0, good_qty: 9, allocated_good_qty: 3, free_good_qty: 6 });
        return next;
    };
    const grantHandover = () => {
        heldPermissions.add(PERMISSIONS.qc.handoverRead);
        heldPermissions.add(PERMISSIONS.qc.handoverWrite);
    };

    it("BR15: a DIRECT incoming shows no Penyerahan RM entry", () => {
        incoming = withFreeGood("DIRECT");
        grantHandover();
        renderDetail();
        expect(screen.queryByText("Penyerahan ke gudang")).toBeNull();
        expect(screen.queryByRole("button", { name: "Buat draft penyerahan" })).toBeNull();
        expect(screen.queryByText("Lihat daftar penyerahan")).toBeNull();
    });

    it("BR15: an old COUNT incoming with free GOOD still shows the Penyerahan RM entry", () => {
        incoming = withFreeGood("COUNT");
        grantHandover();
        renderDetail();
        expect(screen.getByText("Penyerahan ke gudang")).toBeDefined();
        expect(screen.getByRole("button", { name: "Buat draft penyerahan" })).toBeDefined();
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

    it("AC14: shows the hint with a link to the PO Tracking detail when the account may read tracking", () => {
        incoming = linked();
        heldPermissions.add(PERMISSIONS.purchase.trackingRead);
        renderDetail();
        expect(screen.getByText(HINT)).toBeTruthy();
        const link = screen.getByText("Buka di PO Tracking").closest("a") as HTMLElement;
        expect(link.getAttribute("data-to")).toBe("/purchase/tracking/$poSlug");
        expect(JSON.parse(link.getAttribute("data-params") ?? "null")).toEqual({ poSlug: "po-tracking-1" });
        // F3: no page and no old tab in the link; the detail decides the back tab by the PO status.
        expect(JSON.parse(link.getAttribute("data-search") ?? "null")).toEqual({});
    });

    it("shows the hint without the link when the account cannot read tracking", () => {
        incoming = linked();
        renderDetail();
        expect(screen.getByText(HINT)).toBeTruthy();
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
