import { describe, expect, it } from "vitest";
import type { ResponseForecastRmReportDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { renderRmPlanningTableReport } from "@/features/forecast/rm/planning-report";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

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
    columns: [{ key: "rm_name", label: "Material / Kode" }],
    rows: [{ rm_name: "Material A" }],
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
