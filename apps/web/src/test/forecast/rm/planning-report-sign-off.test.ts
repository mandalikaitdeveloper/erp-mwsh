import { describe, expect, it } from "vitest";
import type { ResponseForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { renderRmPlanningTableReport } from "@/features/forecast/rm/planning-report";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import { APPROVER_IMAGE, approvedUnitRead, confirmedEmptyUnitRead, draftUnitRead, MAKER_IMAGE, staleUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";

const FINGERPRINT = "a".repeat(64);
const signOff: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A <b>",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [
        { email: "c@x.id", name: "Nama C", signature_url: "https://files.example.com/c.png", approved_at: new Date("2026-11-22T03:00:00.000Z") },
        { email: "d@x.id", name: "Nama D", signature_url: null, approved_at: new Date("2026-11-21T03:00:00.000Z") },
    ],
    ...WORKFLOW_FIELDS,
    approver_sign_off: { signer_name: "Nama C", signature_url: "https://files.example.com/c.png", signed_at: new Date("2026-11-22T03:00:00.000Z") },
};
const input = (group?: "FFO"): ResponseForecastRmReportDTO => ({
    title: "Rekomendasi FFO",
    columns: [{ key: "name", label: "Material / Kode" }],
    rows: [{ name: "Material A" }],
    total: 1,
    periods: [],
    history_periods: [],
    po_periods: [],
    ...(group ? { group } : {}),
});

describe("RM Recommendation print with signatures (AC28, AC33)", () => {
    it("gives exactly Dibuat Oleh, Diketahui Oleh (the latest approver), and Disetujui Oleh", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html.match(/class="sign-cell"/g)).toHaveLength(3);
        expect([...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1])).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html.match(/Disetujui Oleh/g)).toHaveLength(1);
        expect(html).toContain("Nama C");
        expect(html).not.toContain("Nama D");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain("23 Nov 2026");
    });

    it("escapes the signer name", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html).toContain("Nama A &lt;b&gt;");
        expect(html).not.toContain("Nama A <b>");
    });

    it("shows the approver in Diketahui Oleh and replaces the static area", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html.match(/Diketahui Oleh/g)).toHaveLength(1);
        expect(html).not.toContain("( Head Dept / Manager )");
        expect(html).not.toContain("Kepala Bagian / Manager");
        expect(html).toContain(".sign-block{");
    });

    it("shows the Head Dept caption and no name without an approver", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, { ...signOff, approver_sign_off: null });

        expect([...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1])).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("( Direktur / CSCO )");
    });

    it("keeps the static area without a sign-off", () => {
        const html = renderRmPlanningTableReport(input("FFO"));

        expect(html).toContain("Diketahui Oleh");
        expect(html).not.toContain('class="sign-cell"');
    });

    it("keeps the Master RM print (no group) without the boxes", () => {
        const html = renderRmPlanningTableReport(input(), undefined, signOff);

        expect(html).not.toContain('class="sign-cell"');
        expect(html).toContain("Diketahui Oleh");
    });

    it("prints after load through the painted trigger", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html).toContain('window.addEventListener("load"');
        expect(html).toContain("document.fonts.ready");
    });
});

describe("RM Recommendation print, partial note (F2)", () => {
    it("adds the note for a partial print", () => {
        expect(renderRmPlanningTableReport(input("FFO"), undefined, signOff, true)).toContain("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("adds no note for a whole-unit print", () => {
        expect(renderRmPlanningTableReport(input("FFO"), undefined, signOff)).not.toContain("Tanda tangan berlaku");
    });

    it("shows ( Direktur / CSCO ) once and never a double wrap, with an approver", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
        expect(html).not.toContain("( (");
        expect(html).not.toContain(") )");
    });

    it("shows ( Head Dept / Manager ) and ( Direktur / CSCO ) once each and no double wrap, without an approver", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, { ...signOff, approver_sign_off: null });

        expect(html.match(/\( Head Dept \/ Manager \)/g)).toHaveLength(1);
        expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
        expect(html).not.toContain("( (");
        expect(html).not.toContain(") )");
    });

    it("keeps the legacy captions of the unsigned default area, each wrapped once", () => {
        const html = renderRmPlanningTableReport(input("FFO"));

        expect(html.match(/\( PPIC \)/g)).toHaveLength(1);
        expect(html.match(/\( Head Dept \/ Manager \)/g)).toHaveLength(1);
        expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
        expect(html).not.toContain("( (");
    });
});

// The three prints read the unit of the new flow and build their boxes from it (T58, BR23, AC30).
describe("RM print of a unit of the new flow (BR23, AC30)", () => {
    const titles = (html: string) => [...html.matchAll(/class="sign-title">([^<]*)</g)].map((m) => m[1]);

    it("AC30: an APPROVED unit gives Dibuat Oleh, Diketahui Oleh, and the box '( Direktur / CSCO )' with no signer, with both signature images", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, approvedUnitRead());

        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html.match(/class="sign-cell"/g)).toHaveLength(3);
        expect(html.match(/class="sign-name"/g)).toHaveLength(2); // the third box has no signer
        expect(html).toContain("Rina PPIC");
        expect(html).toContain("Budi Manager");
        expect(html).toContain(`<img class="sign-img" src="${MAKER_IMAGE}"`);
        expect(html).toContain(`<img class="sign-img" src="${APPROVER_IMAGE}"`);
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain("<table");
    });

    it("a DRAFT unit gives the unsigned note and the Head Dept caption, with the third box unchanged", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, draftUnitRead());

        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Belum ditandatangani");
        expect(html).toContain("( Head Dept / Manager )");
        expect(html.match(/\( Direktur \/ CSCO \)/g)).toHaveLength(1);
    });

    it("a CONFIRMED_EMPTY unit prints the note 'Rekomendasi kosong dikonfirmasi' in place of the table, with the three boxes and the confirmer", () => {
        const html = renderRmPlanningTableReport({ ...input("FFO"), rows: [], total: 0 }, undefined, confirmedEmptyUnitRead());

        expect(html).toContain("Rekomendasi kosong dikonfirmasi");
        expect(html).not.toContain("<table");
        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Budi Manager");
        expect(html).toContain(`<img class="sign-img" src="${APPROVER_IMAGE}"`);
    });

    // T61 r1 (R1-R1-F13, BR7, BR23): the RM print of a stale unit gives the stale note, not the old signer.
    it("a unit with the blocker SIGN_OFF_STALE prints the stale note and not the signer", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, staleUnitRead());

        expect(html).toContain("isi berubah setelah ditandatangani");
        expect(html).not.toContain("Rina PPIC");
    });

    it("a legacy sign-off view prints as before: its table, no empty note", () => {
        const html = renderRmPlanningTableReport(input("FFO"), undefined, signOff);

        expect(html).toContain("<table");
        expect(html).not.toContain("Rekomendasi kosong dikonfirmasi");
    });

    it("escapes the signer name of the unit read", () => {
        const unit = approvedUnitRead();
        const html = renderRmPlanningTableReport(input("FFO"), undefined, { ...unit, maker: unit.maker && { ...unit.maker, signer_name: "Rina <b>" } });

        expect(html).toContain("Rina &lt;b&gt;");
        expect(html).not.toContain("Rina <b>");
    });
});
