import { describe, expect, it } from "vitest";
import type { ResponseSignOffDTO, SignOffApproverDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import {
    PAINTED_PRINT_TRIGGER,
    SIGNATURE_BLOCK_CSS,
    approverBoxes,
    recommendationSignatureBoxes,
    renderSignatureBlock,
    safeSignatureSrc,
} from "@/lib/utils/print-signature";

const ORIGIN = "https://erp.example.com";
const FINGERPRINT = "e".repeat(64);
const approver = (name: string, url: string | null = null): SignOffApproverDTO => ({
    email: `${name}@x.id`,
    name,
    signature_url: url,
    approved_at: new Date("2026-11-22T03:00:00.000Z"),
});
const view = (patch: Partial<ResponseSignOffDTO>): ResponseSignOffDTO => ({
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [],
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

    it("rejects null and undefined", () => {
        expect(safeSignatureSrc(null, ORIGIN)).toBeNull();
        expect(safeSignatureSrc(undefined, ORIGIN)).toBeNull();
    });

    it("rejects a relative URL when the origin is unknown", () => {
        expect(safeSignatureSrc("/a.png", "")).toBeNull();
    });
});

describe("recommendationSignatureBoxes", () => {
    it("puts Dibuat Oleh first, then one Disetujui Oleh per approver", () => {
        const boxes = recommendationSignatureBoxes(view({ approvers: [approver("Nama C"), approver("Nama D")] }));

        expect(boxes.map((box) => box.title)).toEqual(["Dibuat Oleh", "Disetujui Oleh", "Disetujui Oleh"]);
        expect(boxes[0]).toMatchObject({ name: "Nama A", imageUrl: "https://files.example.com/a.png" });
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
        const html = renderSignatureBlock(recommendationSignatureBoxes(view({ approvers: [approver("Nama C")] })), ORIGIN);

        expect(html.match(/class="sign-cell"/g)).toHaveLength(2);
        expect(html).toContain("Dibuat Oleh");
        expect(html).toContain("Disetujui Oleh");
        expect(html).toContain("Nama A");
        expect(html).toContain("Nama C");
        expect(html).toContain("23 Nov 2026");
    });

    it("escapes every name and note", () => {
        const html = renderSignatureBlock(approverBoxes([approver(`<script>alert(1)</script>"x"`)]), ORIGIN);

        expect(html).not.toContain("<script>");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;&quot;x&quot;");
    });

    it("puts only a safe URL into src and drops the image otherwise", () => {
        const safe = renderSignatureBlock(approverBoxes([approver("Nama C", "https://files.example.com/c.png")]), ORIGIN);
        const unsafe = renderSignatureBlock(approverBoxes([approver("Nama D", "javascript:alert(1)")]), ORIGIN);
        const attack = renderSignatureBlock(approverBoxes([approver("Nama E", `https://files.example.com/"onerror="alert(1)`)]), ORIGIN);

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
