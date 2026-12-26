// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
    RECOMMENDATION_BLOCKER_ACTION,
    RECOMMENDATION_BLOCKER_CAUSE,
    RECOMMENDATION_BLOCKER_OWNER,
    type RecommendationBlockerDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import { BLOCKER_ACTION_TEXT, BLOCKER_OWNER_LABELS } from "@/features/forecast/recommendation/components/blocker-text";
import { RecommendationBlockerStrip } from "@/features/forecast/recommendation/components/recommendation-blocker-strip";
import { blocker, ITEM_A, ITEM_B } from "./unit-panel.fixtures";

const strip = () => screen.getByRole("alert");

describe("blocker texts (ui.md → Blocking indicators, column Codes; SE2)", () => {
    test.each(RECOMMENDATION_BLOCKER_OWNER)("owner %s has a label", (owner) => {
        expect(BLOCKER_OWNER_LABELS[owner].length).toBeGreaterThan(0);
    });
    test.each(RECOMMENDATION_BLOCKER_ACTION)("action %s has a text", (action) => {
        expect(BLOCKER_ACTION_TEXT[action].length).toBeGreaterThan(0);
    });
    test("the labels and texts of ui.md", () => {
        expect(BLOCKER_OWNER_LABELS).toMatchObject({ PPIC: "PPIC", MANAGER_SC: "Manager SC", PURCHASE: "Purchase", ADMIN_FORECAST: "Admin Forecast", ADMIN_KURS: "Admin Kurs" });
        expect(BLOCKER_ACTION_TEXT.SET_PREFERRED_SUPPLIER).toBe("Atur supplier utama item");
        expect(BLOCKER_ACTION_TEXT.APPROVE_OR_REJECT).toBe("Setujui atau Tolak");
        expect(BLOCKER_ACTION_TEXT.EDIT_AND_RESUBMIT).toBe("Ubah, lalu ajukan ulang");
        expect(BLOCKER_ACTION_TEXT.REJECT_THEN_RESUBMIT).toBe("Tolak, lalu PPIC mengajukan ulang");
    });
});

describe("RecommendationBlockerStrip: one Alert with the cause, the owners, and the action (AC5, AC20a, AC31, BR24)", () => {
    test("renders nothing for a unit with no blocker", () => {
        const { container } = render(<RecommendationBlockerStrip blockers={[]} rejectNote={null} />);
        expect(container.textContent).toBe("");
    });

    test("WAITING_APPROVAL: the wireframe line of ui.md", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "WAITING_APPROVAL", owners: ["MANAGER_SC"], action: "APPROVE_OR_REJECT" })]} rejectNote={null} />);
        expect(strip().textContent).toContain("Menunggu Approval Manager Supply Chain");
        expect(strip().textContent).toContain("Pemilik: Manager SC");
        expect(strip().textContent).toContain("Aksi: Setujui atau Tolak");
    });

    test("EMPTY_CONFIRMATION_REQUIRED (AC20a)", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "EMPTY_CONFIRMATION_REQUIRED", owners: ["MANAGER_SC"], action: "CONFIRM_EMPTY" })]} rejectNote={null} />);
        expect(strip().textContent).toContain("Perlu konfirmasi kosong — Manager SC");
        expect(strip().textContent).toContain("Aksi: Konfirmasi Kosong");
    });

    test("REVISION_REQUIRED carries the reject reason, owner PPIC", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "REVISION_REQUIRED", owners: ["PPIC"], action: "EDIT_AND_RESUBMIT" })]} rejectNote="Qty salah" />);
        expect(strip().textContent).toContain("Perlu revisi: Qty salah");
        expect(strip().textContent).toContain("Pemilik: PPIC");
        expect(strip().textContent).toContain("Aksi: Ubah, lalu ajukan ulang");
    });

    test("shows every cause of the unit, not only the first (BR24)", () => {
        render(
            <RecommendationBlockerStrip
                blockers={[
                    blocker({ cause: "NOT_SUBMITTED", owners: ["PPIC"], action: "SUBMIT" }),
                    blocker({ cause: "RM_PERIOD_FINALIZED", owners: ["ADMIN_FORECAST"], action: "UNFINALIZE_PERIOD" }),
                    blocker({ cause: "RATE_MISSING", owners: ["ADMIN_KURS"], action: "REFRESH_RATE" }),
                ]}
                rejectNote={null}
            />,
        );
        expect(within(strip()).getAllByRole("listitem")).toHaveLength(3);
        expect(strip().textContent).toContain("Belum diajukan PPIC");
        expect(strip().textContent).toContain("Periode sudah di-finalize");
        expect(strip().textContent).toContain("Pemilik: Admin Forecast");
        expect(strip().textContent).toContain("Aksi: Buka periode (Unfinalize)");
        expect(strip().textContent).toContain("Kurs belum tersedia");
        expect(strip().textContent).toContain("Pemilik: Admin Kurs");
        expect(strip().textContent).toContain("Aksi: Perbarui kurs");
    });

    test("SIGN_OFF_STALE advises Tolak, then resubmit (Manager SC)", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "SIGN_OFF_STALE", owners: ["MANAGER_SC"], action: "REJECT_THEN_RESUBMIT" })]} rejectNote={null} />);
        expect(strip().textContent).toContain("Isi berubah setelah diajukan");
        expect(strip().textContent).toContain("Aksi: Tolak, lalu PPIC mengajukan ulang");
    });

    test.each(["NO_PREFERRED_SUPPLIER", "MULTIPLE_PREFERRED_SUPPLIERS"] as const)("SUPPLIER_MISSING lists each item row (sku, name) for the item cause %s", (cause) => {
        render(
            <RecommendationBlockerStrip
                blockers={[blocker({
                    cause: "SUPPLIER_MISSING", owners: ["PURCHASE"], action: "SET_PREFERRED_SUPPLIER",
                    rows: [{ item_id: ITEM_A, sku: "RM-005", name: "Botol 30ml", cause }, { item_id: ITEM_B, sku: "RM-006", name: "Tutup Gold", cause }],
                })]}
                rejectNote={null}
            />,
        );
        expect(strip().textContent).toContain("Pemilik: Purchase");
        expect(strip().textContent).toContain("Aksi: Atur supplier utama item");
        expect(strip().textContent).toContain("RM-005");
        expect(strip().textContent).toContain("Botol 30ml");
        expect(strip().textContent).toContain("RM-006");
        expect(strip().textContent).toContain("Tutup Gold");
        expect(strip().textContent).toContain("Supplier belum tersedia");
    });

    test("LEGACY shows both owners PPIC and Manager SC (SE2, P1-R28-F5)", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "LEGACY", owners: ["PPIC", "MANAGER_SC"], action: "FINISH_ON_CANDIDATES" })]} rejectNote={null} />);
        expect(strip().textContent).toContain("Unit masih memakai alur lama");
        expect(strip().textContent).toContain("Pemilik: PPIC dan Manager SC");
        expect(strip().textContent).toContain("Aksi: Selesaikan di halaman Kandidat WO");
    });

    test("LEGACY_FINISHED shows both owners Purchase and PPIC and the closed text (AC59)", () => {
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "LEGACY_FINISHED", owners: ["PURCHASE", "PPIC"], action: "NO_ACTION" })]} rejectNote={null} />);
        expect(strip().textContent).toContain("Unit lama sudah selesai. Tidak ada aksi lagi.");
        expect(strip().textContent).toContain("Pemilik: Purchase dan PPIC");
    });

    test("PO_OPEN_QTY shows po_number, supplier_name, and open_qty of each pos[] entry (SE2)", () => {
        const pos: NonNullable<RecommendationBlockerDTO["pos"]> = [
            { po_slug: "po-12", po_number: "PO-0012", supplier_name: "PT Wangi", status: "ORDERED", open_qty: 40, item_sku: "RM-040", unit_name: "KG" },
            // A legacy line without an item or a unit keeps the plain quantity text.
            { po_slug: "po-13", po_number: "PO-0013", supplier_name: "CV Harum", status: "PARTIALLY_RECEIVED", open_qty: 15, item_sku: null, unit_name: null },
        ];
        render(<RecommendationBlockerStrip blockers={[blocker({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos })]} rejectNote={null} />);
        const lines = within(strip()).getAllByRole("listitem").map((item) => item.textContent ?? "").join("\n");
        expect(lines).toContain("PO-0012");
        expect(lines).toContain("PT Wangi");
        expect(lines).toContain("RM-040: 40 KG");
        expect(lines).toContain("PO-0013");
        expect(lines).toContain("CV Harum");
        expect(lines).toContain("qty terbuka 15");
        expect(strip().textContent).toContain("Aksi: Batalkan qty PO");
    });

    test("ARC item (be-core r3): the entries of one PO line group by po_slug, so each PO shows once for every PO cause", () => {
        // D2: the two lines of one PO have other SKUs and other units, so 10 and 3 are not matched by guess.
        const wangi = (open_qty: number, status: "DRAFT" | "PENDING_APPROVAL" | "ORDERED" = "ORDERED") =>
            ({ po_slug: "po-12", po_number: "PO-0012", supplier_name: "PT Wangi", status, open_qty, item_sku: open_qty === 10 ? "RM-010" : "RM-003", unit_name: open_qty === 10 ? "KG" : "PCS" });
        const harum = { po_slug: "po-13", po_number: "PO-0013", supplier_name: "CV Harum", status: "ORDERED" as const, open_qty: 15, item_sku: "RM-015", unit_name: "LTR" };
        const draft = (open_qty: number) => ({ po_slug: "dpo-1", po_number: null, supplier_name: "PT Wangi", status: "DRAFT" as const, open_qty, item_sku: null, unit_name: null });

        render(
            <RecommendationBlockerStrip
                blockers={[
                    blocker({ cause: "DRAFT_PO_CREATED", owners: ["PURCHASE"], action: "VIEW_DRAFT_PO", pos: [draft(10), draft(3)] }),
                    blocker({ cause: "DRAFT_PO_OPEN", owners: ["PURCHASE"], action: "DELETE_DRAFT_WITH_REASON", pos: [draft(10), draft(3)] }),
                    blocker({ cause: "PO_PENDING_APPROVAL", owners: ["PURCHASE"], action: "REQUEST_CORRECTION_THEN_DELETE", pos: [wangi(10, "PENDING_APPROVAL"), wangi(3, "PENDING_APPROVAL")] }),
                    blocker({ cause: "PO_OPEN_QTY", owners: ["PURCHASE"], action: "CANCEL_PO_QTY", pos: [wangi(10), wangi(3), harum] }),
                ]}
                rejectNote={null}
            />,
        );

        const text = strip().textContent ?? "";
        expect(text.match(/Draft PO sudah dibuat: Draft(?!,)/g)).toHaveLength(1);
        expect(text.match(/Draft PO masih terbuka: Draft — PT Wangi/g)).toHaveLength(1);
        expect(text.match(/PO menunggu persetujuan: PO-0012 — PT Wangi/g)).toHaveLength(1);
        expect(text.match(/PO berjalan: PO-0012 — PT Wangi/g)).toHaveLength(1);
        // Each line of a PO with several lines keeps its own quantity under the one PO; a PO with one line keeps its single line.
        expect(text).toContain("RM-010: 10 KG");
        expect(text).toContain("RM-003: 3 PCS");
        expect(text).toContain("PO berjalan: PO-0013 — CV Harum, RM-015: 15 LTR");
    });

    test("DRAFT_PO_OPEN names a draft without a number as Draft, and PO_PENDING_APPROVAL asks for a correction", () => {
        render(
            <RecommendationBlockerStrip
                blockers={[
                    blocker({ cause: "DRAFT_PO_OPEN", owners: ["PURCHASE"], action: "DELETE_DRAFT_WITH_REASON", pos: [{ po_slug: "dpo-1", po_number: null, supplier_name: "PT Wangi", status: "DRAFT", open_qty: 40, item_sku: null, unit_name: null }] }),
                    blocker({ cause: "PO_PENDING_APPROVAL", owners: ["PURCHASE"], action: "REQUEST_CORRECTION_THEN_DELETE", pos: [{ po_slug: "po-12", po_number: "PO-0012", supplier_name: "PT Wangi", status: "PENDING_APPROVAL", open_qty: 40, item_sku: null, unit_name: null }] }),
                ]}
                rejectNote={null}
            />,
        );
        expect(strip().textContent).toContain("Draft PO masih terbuka: Draft — PT Wangi");
        expect(strip().textContent).toContain("Aksi: Hapus draft dengan alasan");
        expect(strip().textContent).toContain("PO menunggu persetujuan: PO-0012");
        expect(strip().textContent).toContain("Aksi: Minta koreksi, lalu hapus draft");
    });

    test("every blocker cause has a text: no cause renders an empty line", () => {
        for (const cause of RECOMMENDATION_BLOCKER_CAUSE) {
            const { unmount } = render(<RecommendationBlockerStrip blockers={[blocker({ cause, owners: ["PPIC"], action: "NO_ACTION" })]} rejectNote="alasan" />);
            const line = within(strip()).getAllByRole("listitem")[0]?.textContent ?? "";
            expect(line.trim().startsWith("Pemilik") || line.trim().length === 0, cause).toBe(false);
            unmount();
        }
    });
});
