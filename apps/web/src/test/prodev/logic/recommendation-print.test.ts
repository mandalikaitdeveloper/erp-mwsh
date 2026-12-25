import { describe, expect, it } from "vitest";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { renderProdevRecommendationPrintHtml } from "@/features/prodev/recommendation-print";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { APPROVER_IMAGE, approvedUnitRead, confirmedEmptyUnitRead, MAKER_IMAGE, staleUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";
import { PRODEV_UNIT } from "@/test/forecast/recommendation/unit-panel.fixtures";

const signOff: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: "4".repeat(64),
    signer_name: "Nama P",
    signer_email: "p@x.id",
    signature_url: "https://files.example.com/p.png",
    signed_at: new Date("2026-12-02T03:15:00.000Z"),
    approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: new Date("2026-12-01T03:00:00.000Z") }],
    ...WORKFLOW_FIELDS,
    approver_sign_off: { signer_name: "Nama C", signature_url: null, signed_at: new Date("2026-12-01T03:00:00.000Z") },
};
const row = (patch: Partial<ResponseProdevRecommendationDTO> = {}): ResponseProdevRecommendationDTO => ({
    item_id: "33333333-3333-4333-8333-333333333333", sku: "RM-A", name: "Botol 100", item_type: "RM", uom: "pcs", monthly_need: [],
    need_quantity: 100, safety_quantity: 10, target_quantity: 110, correction: null,
    approved_quantity: 30, recommendation_quantity: 80, work_orders: [], ...patch,
});
const period = { month: 12, year: 2026 };

describe("Prodev Recommendation print (AC34)", () => {
    it("prints the table columns of the screen, the period, and the sign-off boxes", () => {
        const html = renderProdevRecommendationPrintHtml([row({ work_orders: [{ id: 7, version: 1, month: 12, year: 2026, status: "DRAFT", quantity: 40 }] })], period, signOff);

        for (const label of ["Kebutuhan Proyeksi", "Safety", "Target", "Sudah dipesan", "Rekomendasi", "WO Prodev"]) expect(html).toContain(label);
        expect(html).toContain("Botol 100");
        expect(html).toContain("Des 2026 · 40");
        expect(html).toContain("Periode: Desember 2026");
        expect(html.indexOf("Dibuat Oleh")).toBeLessThan(html.indexOf("Disetujui Oleh"));
        expect(html).toContain("Nama P");
        expect(html).toContain('<img class="sign-img" src="https://files.example.com/p.png"');
        expect(html).toContain("Nama C");
    });

    // Elements row: Print "Rekomendasi Material" — the SKU first, "Nama Material" replaces "Nama RM" (AC13).
    it("titles the print 'Rekomendasi Material' and heads the first columns SKU and Nama Material", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, signOff);

        expect(html).toContain("Rekomendasi Material");
        const headers = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);
        // The print table adds its own "#" column first.
        expect(headers.slice(0, 4)).toEqual(["#", "SKU", "Nama Material", "Satuan"]);
        expect(html).not.toContain("Kode RM");
        expect(html).not.toContain("Nama RM");
        expect(html).toContain("RM-A");
    });

    it("escapes a material name", () => {
        const html = renderProdevRecommendationPrintHtml([row({ name: "<script>alert(1)</script>" })], period, signOff);

        expect(html).not.toContain("<script>alert(1)");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    });

    it("shows the unsigned note when the unit is not signed", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, { ...signOff, status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null, approver_sign_off: null });

        expect(html).toContain("Belum ditandatangani");
        expect(html).not.toContain("Nama P");
    });

    it("prints the empty text for no rows and keeps the boxes", () => {
        const html = renderProdevRecommendationPrintHtml([], period, signOff);

        expect(html).toContain("Belum ada rekomendasi material.");
        expect(html).toContain("Nama P");
    });

    it("gives exactly Dibuat Oleh, Diketahui Oleh (the approver), and Disetujui Oleh (fixed text)", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, signOff);
        const titles = [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

        expect(titles).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Nama C");
        expect(html).not.toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("shows the Head Dept caption and no name without an approver", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, { ...signOff, approver_sign_off: null });
        const titles = [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

        expect(titles).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("never double-wraps the captions, with and without an approver", () => {
        for (const html of [renderProdevRecommendationPrintHtml([row()], period, signOff), renderProdevRecommendationPrintHtml([row()], period, { ...signOff, approver_sign_off: null })]) {
            expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
            expect(html).not.toContain("( (");
        }
    });
});

describe("Prodev Recommendation print of a unit of the new flow (BR23, AC30)", () => {
    const titles = (html: string) => [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

    it("AC30: boxes from the unit read: Dibuat Oleh, Diketahui Oleh, and '( Direktur / CSCO )' with no signer, with the images", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, approvedUnitRead(PRODEV_UNIT));

        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html.match(/class="sign-name"/g)).toHaveLength(2);
        expect(html).toContain(`<img class="sign-img" src="${MAKER_IMAGE}"`);
        expect(html).toContain(`<img class="sign-img" src="${APPROVER_IMAGE}"`);
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain("Botol 100");
    });

    it("a CONFIRMED_EMPTY unit prints 'Rekomendasi kosong dikonfirmasi' in place of the table and keeps the three boxes", () => {
        const html = renderProdevRecommendationPrintHtml([], period, confirmedEmptyUnitRead(PRODEV_UNIT));

        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).not.toContain("Belum ada rekomendasi material.");
        expect(html).not.toContain("<table");
        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Budi Manager");
    });

    // T61 r1 (R1-R1-F11, BR14, BR23): a unit confirmed empty can still list a WO of quantity 0; the print shows the note, not the table.
    it("a CONFIRMED_EMPTY unit prints the note and no table although the screen still lists a material with a zero-quantity WO", () => {
        const html = renderProdevRecommendationPrintHtml(
            [row({ work_orders: [{ id: 7, version: 1, month: 12, year: 2026, status: "DRAFT", quantity: 0 }] })], period, confirmedEmptyUnitRead(PRODEV_UNIT),
        );

        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).not.toContain("Botol 100");
        expect(html).not.toContain("<table");
    });

    // T61 r1 (R1-R1-F13, BR7, BR23): a stale sign-off must not carry the name of the old signature over the new table.
    it("a unit with the blocker SIGN_OFF_STALE prints the stale note and not the signer", () => {
        const html = renderProdevRecommendationPrintHtml([row()], period, staleUnitRead(PRODEV_UNIT));

        expect(html).toContain("isi berubah setelah ditandatangani");
        expect(html).not.toContain("Rina PPIC");
    });

    it("a legacy view with no rows keeps its own empty text", () => {
        const html = renderProdevRecommendationPrintHtml([], period, signOff);

        expect(html).toContain("Belum ada rekomendasi material.");
        expect(html).not.toContain("Rekomendasi kosong dikonfirmasi");
    });
});
