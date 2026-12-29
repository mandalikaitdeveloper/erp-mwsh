import { describe, expect, it } from "vitest";
import { APPROVAL_STAGE_LABELS, isUnitLocked, STAGE_LABELS, UNIT_LOCK_HINT, unitLockHint } from "@/components/signature/unit-stage";

// The stage helpers read the stages of the new flow too (BR22, ui.md:31). Each new-flow stage and a legacy unit have a case.
describe("new-flow stages (ui.md:31, BR22)", () => {
    it("labels the five stages of the new flow (ui.md → Unit panel, Stage pill)", () => {
        expect(APPROVAL_STAGE_LABELS).toEqual({
            DRAFT: "Draf",
            WAITING_APPROVAL: "Menunggu Approval",
            REVISION_REQUIRED: "Perlu Revisi",
            APPROVED: "Disetujui",
            CONFIRMED_EMPTY: "Kosong Terkonfirmasi",
        });
    });
    it.each([
        ["DRAFT", false],
        ["WAITING_APPROVAL", true],
        ["REVISION_REQUIRED", false],
        ["APPROVED", true],
        ["CONFIRMED_EMPTY", false],
    ] as const)("%s: locked = %s", (stage, locked) => {
        expect(isUnitLocked(stage)).toBe(locked);
    });
    it("replaces the old hint: WAITING_APPROVAL waits for Manager SC, APPROVED asks for Mulai Revisi", () => {
        expect(unitLockHint("WAITING_APPROVAL")).toBe("Tunggu keputusan Manager SC");
        expect(unitLockHint("APPROVED")).toBe("Mulai Revisi dulu");
    });
    it("keeps the old hint for a legacy unit and gives none for an open stage", () => {
        expect(unitLockHint("DIAJUKAN")).toBe(UNIT_LOCK_HINT);
        expect(unitLockHint("DIRILIS")).toBe(UNIT_LOCK_HINT);
        expect(unitLockHint("DRAFT")).toBeNull();
        expect(unitLockHint("REVISION_REQUIRED")).toBeNull();
        expect(unitLockHint(undefined)).toBeNull();
    });
    it("keeps the legacy stages locked as before (regression for a legacy unit)", () => {
        expect(isUnitLocked("DIAJUKAN")).toBe(true);
        expect(isUnitLocked("DIRILIS")).toBe(true);
        expect(isUnitLocked("DRAFT")).toBe(false);
    });
});

describe("stage labels and lock", () => {
    it("labels the three stages (ui.md → Signature panel)", () => {
        expect(STAGE_LABELS).toEqual({ DRAFT: "Draf", DIAJUKAN: "Diajukan", DIRILIS: "Dirilis" });
    });
    it("locks the WO writers in DIAJUKAN and DIRILIS only", () => {
        expect(isUnitLocked("DRAFT")).toBe(false);
        expect(isUnitLocked("DIAJUKAN")).toBe(true);
        expect(isUnitLocked("DIRILIS")).toBe(true);
        expect(isUnitLocked(undefined)).toBe(false);
    });
    it("keeps the lock hint text of ui.md", () => {
        expect(UNIT_LOCK_HINT).toBe("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.");
    });
});
