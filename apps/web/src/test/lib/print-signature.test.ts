import { describe, expect, it } from "vitest";
import type { ApproverSignOffDTO, ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
    MANAGER_SC_CAPTION,
    PAINTED_PRINT_TRIGGER,
    PARTIAL_PRINT_NOTE,
    PPIC_CAPTION,
    legacyFinishedSignatureBoxes,
    SIGNATURE_BLOCK_CSS,
    formatSignOffPeriod,
    recommendationSignatureBoxes,
    renderSignatureBlock,
    renderSignedTablePrintHtml,
    safeSignatureSrc,
} from "@/lib/utils/print-signature";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

const ORIGIN = "https://erp.example.com";
const FINGERPRINT = "e".repeat(64);
const approver = (name: string, url: string | null = null, at = "2026-11-22T03:00:00.000Z"): ApproverSignOffDTO => ({
    signer_name: name,
    signature_url: url,
    signed_at: new Date(at),
});
const view = (patch: Partial<ResponseSignOffDTO>): ResponseSignOffDTO => ({
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [],
    ...WORKFLOW_FIELDS,
    ...patch,
});

describe("safeSignatureSrc", () => {
    it("allows an https URL", () => {
        expect(safeSignatureSrc("https://files.example.com/a.png?sig=1", ORIGIN)).toBe("https://files.example.com/a.png?sig=1");
    });

    it("allows a same-origin URL, also over http and relative", () => {
        expect(safeSignatureSrc("http://localhost:3001/api/a.png", "http://localhost:3001")).toBe("http://localhost:3001/api/a.png");
        expect(safeSignatureSrc("/api/app/me/signature/file", ORIGIN)).toBe("https://erp.example.com/api/app/me/signature/file");
    });

    it.each([
        ["a javascript URL", "javascript:alert(1)"],
        ["a data URL", "data:image/svg+xml,<svg onload=alert(1)>"],
        ["a cross-origin http URL", "http://files.example.com/a.png"],
        ["a blob URL", "blob:https://erp.example.com/1"],
        ["an empty string", ""],
    ])("rejects %s", (_label, url) => {
        expect(safeSignatureSrc(url, ORIGIN)).toBeNull();
    });

    describe("image source rule by page protocol", () => {
        const HTTP_PAGE = "http://localhost:3001";

        it("accepts a cross-origin http URL on an http page and returns the absolute href", () => {
            expect(safeSignatureSrc("http://127.0.0.1:9100/bucket/a.webp?sig=1", HTTP_PAGE)).toBe("http://127.0.0.1:9100/bucket/a.webp?sig=1");
        });

        it("refuses a cross-origin http URL on an https page (no mixed content)", () => {
            expect(safeSignatureSrc("http://127.0.0.1:9100/bucket/a.webp", ORIGIN)).toBeNull();
        });

        it("accepts an https URL on an https page and on an http page", () => {
            expect(safeSignatureSrc("https://files.example.com/a.png", ORIGIN)).toBe("https://files.example.com/a.png");
            expect(safeSignatureSrc("https://files.example.com/a.png", HTTP_PAGE)).toBe("https://files.example.com/a.png");
        });

        it.each([
            ["javascript:", "javascript:alert(1)"],
            ["data:", "data:image/svg+xml,<svg onload=alert(1)>"],
            ["blob:", "blob:http://localhost:3001/1"],
            ["ftp:", "ftp://files.example.com/a.png"],
        ])("refuses a %s URL on an http page", (_label, url) => {
            expect(safeSignatureSrc(url, HTTP_PAGE)).toBeNull();
        });

        it("refuses a relative URL without an origin and an unparsable URL", () => {
            expect(safeSignatureSrc("/a.png", "")).toBeNull();
            expect(safeSignatureSrc("http://", HTTP_PAGE)).toBeNull();
        });

        it("keeps the attribute escaped for an http image in a print", () => {
            const html = renderSignatureBlock(recommendationSignatureBoxes(view({ signature_url: `http://127.0.0.1:9100/a.webp?x="onerror="alert(1)` })), HTTP_PAGE);

            expect(html).toContain('src="http://127.0.0.1:9100/a.webp?x=%22onerror=%22alert(1)"');
            expect(html).not.toContain('"onerror=');
        });
    });

    it("rejects null and undefined", () => {
        expect(safeSignatureSrc(null, ORIGIN)).toBeNull();
        expect(safeSignatureSrc(undefined, ORIGIN)).toBeNull();
    });

    it("rejects a relative URL when the origin is unknown", () => {
        expect(safeSignatureSrc("/a.png", "")).toBeNull();
    });
});

const titles = (html: string): string[] => [...html.matchAll(/class="sign-title">([^<]*)</g)].map((match) => match[1] ?? "");

describe("recommendationSignatureBoxes", () => {
    it("(a) gives exactly Dibuat, Diketahui (the approver sign-off of the unit), and Disetujui (fixed text)", () => {
        const boxes = recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama D", "https://files.example.com/d.png", "2026-11-22T03:00:00.000Z") }));

        expect(boxes.map((box) => box.title)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(boxes[0]).toMatchObject({ name: "Nama A", imageUrl: "https://files.example.com/a.png" });
        expect(boxes[1]).toMatchObject({ name: "Nama D", imageUrl: "https://files.example.com/d.png", at: new Date("2026-11-22T03:00:00.000Z") });
        expect(boxes[2]).toEqual({ title: "Disetujui Oleh", name: null, at: null, imageUrl: null, note: "( Direktur / CSCO )" });
    });

    it("(b) shows the Head Dept caption and no name without an approver sign-off", () => {
        const boxes = recommendationSignatureBoxes(view({}));

        expect(boxes.map((box) => box.title)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(boxes[1]).toEqual({ title: "Diketahui Oleh", name: null, at: null, imageUrl: null, note: "( Head Dept / Manager )" });
    });

    it("keeps the three boxes for an UNSIGNED unit", () => {
        const boxes = recommendationSignatureBoxes(view({ status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null, approver_sign_off: approver("Nama C") }));

        expect(boxes.map((box) => box.title)).toEqual(["Dibuat Oleh", "Diketahui Oleh", "Disetujui Oleh"]);
        expect(boxes[1]).toMatchObject({ name: "Nama C" });
    });

    it("keeps a Dibuat Oleh box with a note when UNSIGNED", () => {
        const boxes = recommendationSignatureBoxes(view({ status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null }));

        expect(boxes[0]).toMatchObject({ title: "Dibuat Oleh", name: null, imageUrl: null, note: "Belum ditandatangani" });
    });

    it("shows no signer name or image when STALE", () => {
        const boxes = recommendationSignatureBoxes(view({ status: "STALE", signer_name: null, signature_url: null, signed_at: null }));

        expect(boxes[0]).toMatchObject({ name: null, imageUrl: null, note: "Belum ditandatangani — isi berubah setelah ditandatangani" });
    });
});

describe("renderSignatureBlock", () => {
    it("renders one cell per box with its title, name, and date", () => {
        const html = renderSignatureBlock(recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama C") })), ORIGIN);

        expect(html.match(/class="sign-cell"/g)).toHaveLength(3);
        expect(html).toContain("Dibuat Oleh");
        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("Nama A");
        expect(html).toContain("Nama C");
        expect(html).toContain("( Direktur / CSCO )");
        expect(html).toContain("23 Nov 2026");
    });

    it("(c) escapes every name and note", () => {
        const html = renderSignatureBlock(recommendationSignatureBoxes(view({ signer_name: "<b>A</b>", approver_sign_off: approver(`<script>alert(1)</script>"x"`) })), ORIGIN);

        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;&quot;x&quot;");
        expect(html).toContain("&lt;b&gt;A&lt;/b&gt;");
    });

    it("puts only a safe URL into src and drops the image otherwise", () => {
        const safe = renderSignatureBlock(recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama C", "https://files.example.com/c.png") })).slice(1), ORIGIN);
        const unsafe = renderSignatureBlock(recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama D", "javascript:alert(1)") })).slice(1), ORIGIN);
        const attack = renderSignatureBlock(recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama E", `https://files.example.com/"onerror="alert(1)`) })).slice(1), ORIGIN);

        expect(safe).toContain('<img class="sign-img" src="https://files.example.com/c.png"');
        expect(unsafe).not.toContain("<img");
        expect(unsafe).not.toContain("javascript:");
        expect(attack).not.toContain('"onerror=');
    });

    it("renders nothing for an empty list", () => {
        expect(renderSignatureBlock([], ORIGIN)).toBe("");
    });
});

describe("print constants", () => {
    it("lays out three boxes per row in grayscale", () => {
        expect(SIGNATURE_BLOCK_CSS).toContain("repeat(3");
        expect(SIGNATURE_BLOCK_CSS).toMatch(/height:\s*48px/);
    });

    it("waits for load and the painted frames before print()", () => {
        expect(PAINTED_PRINT_TRIGGER).toContain('addEventListener("load"');
        expect(PAINTED_PRINT_TRIGGER).toContain("requestAnimationFrame");
        expect(PAINTED_PRINT_TRIGGER.indexOf("load")).toBeLessThan(PAINTED_PRINT_TRIGGER.indexOf("window.print"));
    });
});

describe("formatSignOffPeriod", () => {
    it("writes the full month name and the year", () => {
        expect(formatSignOffPeriod(11, 2026)).toBe("November 2026");
        expect(formatSignOffPeriod(1, 2027)).toBe("Januari 2027");
    });
});

describe("renderSignedTablePrintHtml", () => {
    const options = {
        title: "Rekomendasi Prodev",
        subtitle: "Proyeksi A",
        period: "November 2026",
        columns: [{ label: "Material" }, { label: "Kuantitas", align: "right" as const }],
        rows: [["Oil <i>", "1.200"]],
        emptyText: "Belum ada rekomendasi",
        signOff: view({ approver_sign_off: approver("Nama C") }),
    };

    it("prints the table, the period, and the signature block", () => {
        const html = renderSignedTablePrintHtml(options, ORIGIN);

        expect(html).toContain("Rekomendasi Prodev");
        expect(html).toContain("Periode: November 2026");
        expect(html).toContain('<td class="right">1.200</td>');
        expect(html.match(/class="sign-cell"/g)).toHaveLength(3);
        expect(titles(html)).toEqual(["Dibuat Oleh:", "Diketahui Oleh:", "Disetujui Oleh:"]);
        expect(html).toContain("( Direktur / CSCO )");
        expect(html.indexOf("<table")).toBeLessThan(html.indexOf('class="sign-block"'));
    });

    it("escapes the cells", () => {
        const html = renderSignedTablePrintHtml(options, ORIGIN);

        expect(html).toContain("Oil &lt;i&gt;");
        expect(html).not.toContain("<i>");
    });

    it("shows the empty text and keeps the signature block without rows", () => {
        const html = renderSignedTablePrintHtml({ ...options, rows: [] }, ORIGIN);

        expect(html).toContain("Belum ada rekomendasi");
        expect(html).not.toContain("<table");
        expect(html).toContain('class="sign-block"');
    });

    it("prints after load", () => {
        const html = renderSignedTablePrintHtml(options, ORIGIN);

        expect(html).toContain(PAINTED_PRINT_TRIGGER);
    });
});

describe("partial print note (F2)", () => {
    const boxes = recommendationSignatureBoxes(view({}));

    it("has the agreed text", () => {
        expect(PARTIAL_PRINT_NOTE).toBe("Tanda tangan berlaku untuk seluruh Rekomendasi, bukan hanya baris yang dicetak.");
    });

    it("adds the line after the signature grid for a partial print only", () => {
        const partial = renderSignatureBlock(boxes, ORIGIN, true);
        const whole = renderSignatureBlock(boxes, ORIGIN);

        expect(partial).toContain(PARTIAL_PRINT_NOTE);
        expect(partial.indexOf("sign-block")).toBeLessThan(partial.indexOf(PARTIAL_PRINT_NOTE));
        expect(whole).not.toContain("Tanda tangan berlaku");
    });

    it("flows through the signed table print", () => {
        const base = { title: "T", subtitle: "S", period: "November 2026", columns: [{ label: "A" }], rows: [["x"]], emptyText: "kosong", signOff: view({}) };

        expect(renderSignedTablePrintHtml({ ...base, partial: true }, ORIGIN)).toContain(PARTIAL_PRINT_NOTE);
        expect(renderSignedTablePrintHtml(base, ORIGIN)).not.toContain("Tanda tangan berlaku");
    });
});

describe("Diketahui Oleh comes from the approver sign-off (AC49, BR15, BR30)", () => {
    it("ignores the per-WO approvals of the view", () => {
        const boxes = recommendationSignatureBoxes(view({ approvers: [{ email: "c@x.id", name: "Nama C", signature_url: null, approved_at: new Date("2026-11-22T03:00:00.000Z") }] }));

        expect(boxes[1]).toEqual({ title: "Diketahui Oleh", name: null, at: null, imageUrl: null, note: "( Head Dept / Manager )" });
    });

    it("shows the approver sign-off name, image, and time", () => {
        const boxes = recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama D", "https://files.example.com/d.png", "2026-11-25T03:00:00.000Z") }));

        expect(boxes[1]).toEqual({ title: "Diketahui Oleh", name: "Nama D", at: new Date("2026-11-25T03:00:00.000Z"), imageUrl: "https://files.example.com/d.png" });
    });

    it("prints the date and the hour in both signed boxes, and no date in Disetujui Oleh (BR15, BR17)", () => {
        const html = renderSignatureBlock(recommendationSignatureBoxes(view({ approver_sign_off: approver("Nama D", null, "2026-11-25T03:00:00.000Z") })), "https://erp.example.com");
        const cells = html.split('<div class="sign-cell">').slice(1);
        const date = (cell: string) => /<p class="sign-date">([^<]*)<\/p>/.exec(cell)?.[1] ?? null;

        expect(date(cells[0] as string)).toMatch(/10[.:]15$/);
        expect(date(cells[1] as string)).toMatch(/^25 Nov 2026,? 10[.:]00$/);
        expect(date(cells[2] as string)).toBeNull();
    });

    it("keeps the old box texts for a unit without signatures", () => {
        const boxes = recommendationSignatureBoxes(view({ status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null }));

        expect(boxes[0]).toMatchObject({ note: "Belum ditandatangani" });
        expect(boxes[1]).toMatchObject({ note: "( Head Dept / Manager )" });
        expect(boxes[2]).toMatchObject({ note: "( Direktur / CSCO )" });
    });
});

describe("legacyFinishedSignatureBoxes (purchase estimate BR7)", () => {
    it("has the captions of the wet signatures", () => {
        expect(PPIC_CAPTION).toBe("( PPIC )");
        expect(MANAGER_SC_CAPTION).toBe("( Manager SC )");
    });

    it("gives two empty boxes with the role captions and the fixed director box", () => {
        expect(legacyFinishedSignatureBoxes()).toEqual([
            { title: "Dibuat Oleh", name: null, at: null, imageUrl: null, note: "( PPIC )" },
            { title: "Diketahui Oleh", name: null, at: null, imageUrl: null, note: "( Manager SC )" },
            { title: "Disetujui Oleh", name: null, at: null, imageUrl: null, note: "( Direktur / CSCO )" },
        ]);
    });
});
