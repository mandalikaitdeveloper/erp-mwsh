import { describe, expect, it } from "vitest";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { renderDiscontinuePrintHtml } from "@/features/forecast/discontinue/discontinue-print";
import { materialRow } from "./components/discontinue.fixtures";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { APPROVER_IMAGE, approvedUnitRead, confirmedEmptyUnitRead, MAKER_IMAGE, staleUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";
import { DISCONTINUE_UNIT } from "@/test/forecast/recommendation/unit-panel.fixtures";

const FINGERPRINT = "1".repeat(64);
const signOff: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: new Date("2026-11-22T03:00:00.000Z") }],
    ...WORKFLOW_FIELDS,
    approver_sign_off: { signer_name: "Nama C", signature_url: null, signed_at: new Date("2026-11-22T03:00:00.000Z") },
};
const period = { month: 11, year: 2026 };

describe("Discontinue print (AC34)", () => {
    it("prints the rows, the period, and the sign-off boxes", () => {
        const html = renderDiscontinuePrintHtml([materialRow({ work_order: { id: 1, status: "DRAFT", quantity: 5, version: 1 } })], period, signOff);

        expect(html).toContain("Rekomendasi Discontinue");
        expect(html).toContain("Periode: November 2026");
        expect(html).toContain("Alkohol");
        expect(html).toContain("DRAFT: 5");
        expect(html.indexOf("Dibuat Oleh")).toBeLessThan(html.indexOf("Disetujui Oleh"));
        expect(html).toContain("Nama A");
        expect(html).toContain("Nama C");
    });

    it("AC16: prints the headers SKU and Nama, then Stok next to Open PO, and no Di QC column", () => {
        const html = renderDiscontinuePrintHtml([materialRow({ stock: 50, open_po: 42 })], period, signOff);
        const headers = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
        const body = html.split("<tbody>")[1]?.split("</tbody>")[0] ?? "";
        const cells = [...(body.split("</tr>")[0] ?? "").matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);

        // The first column is the row number "#".
        expect(headers.slice(1, 3)).toEqual(["SKU", "Nama"]);
        expect(headers).not.toContain("Kode RM");
        expect(headers).not.toContain("Nama RM");
        expect(headers).not.toContain("Di QC");
        expect(html).not.toContain("Di QC");
        expect(headers.indexOf("Open PO")).toBe(headers.indexOf("Stok") + 1);
        expect(cells[headers.indexOf("SKU")]).toBe("RM-1");
        expect(cells[headers.indexOf("Stok")]).toBe("50");
        expect(cells[headers.indexOf("Open PO")]).toBe("42");
    });

    it("escapes an item name and an item SKU", () => {
        const html = renderDiscontinuePrintHtml([materialRow({ sku: "<b>RM</b>", name: "<img src=x onerror=alert(1)>" })], period, signOff);

        expect(html).not.toContain("<b>RM</b>");
        expect(html).toContain("&lt;b&gt;RM&lt;/b&gt;");

        expect(html).not.toContain("<img src=x");
        expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    });

    it("prints the empty text and keeps the boxes without rows", () => {
        const html = renderDiscontinuePrintHtml([], period, { ...signOff, status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null, approver_sign_off: null });

        expect(html).toContain("Belum ada kebutuhan material pada periode ini.");
        expect(html).toContain("Belum ditandatangani");
    });

    it("gives exactly Dibuat Oleh, Diketahui Oleh (the approver), and Disetujui Oleh (fixed text)", () => {
        const html = renderDiscontinuePrintHtml([materialRow()], period, signOff);
        const titles = [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

        expect(titles).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Nama C");
        expect(html).not.toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("shows the Head Dept caption and no name without an approver", () => {
        const html = renderDiscontinuePrintHtml([materialRow()], period, { ...signOff, approver_sign_off: null });
        const titles = [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

        expect(titles).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("( Head Dept / Manager )");
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("never double-wraps the captions, with and without an approver", () => {
        for (const html of [renderDiscontinuePrintHtml([materialRow()], period, signOff), renderDiscontinuePrintHtml([materialRow()], period, { ...signOff, approver_sign_off: null })]) {
            expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
            expect(html).not.toContain("( (");
        }
    });
});

describe("Discontinue print of a unit of the new flow (BR23, AC30)", () => {
    const titles = (html: string) => [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

    it("AC30: boxes from the unit read: Dibuat Oleh, Diketahui Oleh, and '( Direktur / CSCO )' with no signer, with the images", () => {
        const html = renderDiscontinuePrintHtml([materialRow()], period, approvedUnitRead(DISCONTINUE_UNIT));

        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html.match(/class="sign-name"/g)).toHaveLength(2);
        expect(html).toContain(`<img class="sign-img" src="${MAKER_IMAGE}"`);
        expect(html).toContain(`<img class="sign-img" src="${APPROVER_IMAGE}"`);
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("a CONFIRMED_EMPTY unit prints 'Rekomendasi kosong dikonfirmasi' in place of the table and keeps the three boxes", () => {
        const html = renderDiscontinuePrintHtml([], period, confirmedEmptyUnitRead(DISCONTINUE_UNIT));

        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).not.toContain("Belum ada kebutuhan material pada periode ini.");
        expect(html).not.toContain("<table");
        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Budi Manager");
    });

    // T61 r1 (R1-R1-F11, BR14, BR23): a unit confirmed empty can still list a WO of quantity 0; the print shows the note, not the table.
    it("a CONFIRMED_EMPTY unit prints the note and no table although the screen still lists a material with a zero-quantity WO", () => {
        const html = renderDiscontinuePrintHtml(
            [materialRow({ work_order: { id: 1, status: "DRAFT", quantity: 0, version: 1 } })], period, confirmedEmptyUnitRead(DISCONTINUE_UNIT),
        );

        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).not.toContain("Alkohol");
        expect(html).not.toContain("<table");
    });

    // T61 r1 (R1-R1-F13, BR7, BR23): a stale sign-off must not carry the name of the old signature over the new table.
    it("a unit with the blocker SIGN_OFF_STALE prints the stale note and not the signer", () => {
        const html = renderDiscontinuePrintHtml([materialRow()], period, staleUnitRead(DISCONTINUE_UNIT));

        expect(html).toContain("isi berubah setelah ditandatangani");
        expect(html).not.toContain("Rina PPIC");
    });

    it("a legacy view with no rows keeps its own empty text", () => {
        const html = renderDiscontinuePrintHtml([], period, signOff);

        expect(html).toContain("Belum ada kebutuhan material pada periode ini.");
        expect(html).not.toContain("Rekomendasi kosong dikonfirmasi");
    });
});
