import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/shared/permissions";
import { APPROVAL_STAGE_LABELS, approverSignKeys, isUnitLocked, signatureActions, STAGE_LABELS, UNIT_LOCK_HINT, unitLockHint } from "@/components/signature/unit-stage";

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

describe("signatureActions", () => {
    const base = { allApproved: true, canSign: true, canApprove: true };

    it("DRAFT: the maker signs, the approver has no action", () => {
        expect(signatureActions({ ...base, stage: "DRAFT" })).toEqual({ maker: "sign", approver: null });
    });
    it("DIAJUKAN: the maker revokes; the approver signs when all WOs are approved", () => {
        expect(signatureActions({ ...base, stage: "DIAJUKAN" })).toEqual({ maker: "revoke", approver: "sign" });
    });
    it("DIAJUKAN with a WO not approved: the approver sign is disabled", () => {
        expect(signatureActions({ ...base, stage: "DIAJUKAN", allApproved: false })).toEqual({ maker: "revoke", approver: "sign-disabled" });
    });
    it("DIRILIS: no maker action; the approver revokes", () => {
        expect(signatureActions({ ...base, stage: "DIRILIS" })).toEqual({ maker: null, approver: "revoke" });
    });
    it("hides each side without its key", () => {
        expect(signatureActions({ ...base, stage: "DIAJUKAN", canSign: false })).toEqual({ maker: null, approver: "sign" });
        expect(signatureActions({ ...base, stage: "DIAJUKAN", canApprove: false })).toEqual({ maker: "revoke", approver: null });
    });
});

describe("approverSignKeys (BR26, A6)", () => {
    const { fragranceCandidateApprove: fragrance, localCandidateApprove: local, importCandidateApprove: imported } = PERMISSIONS.purchase;

    it("maps each RM group to its category key", () => {
        expect(approverSignKeys({ kind: "RM_GROUP", key: "FFO" })).toEqual([fragrance]);
        expect(approverSignKeys({ kind: "RM_GROUP", key: "FP_LOCAL" })).toEqual([local]);
        expect(approverSignKeys({ kind: "RM_GROUP", key: "FP_IMPORT" })).toEqual([imported]);
    });
    it("lets Kertas Tester use the local or the import key", () => {
        expect(approverSignKeys({ kind: "RM_GROUP", key: "TESTER" })).toEqual([local, imported]);
    });
    it("lets Prodev and Discontinue use any of the three keys", () => {
        expect(approverSignKeys({ kind: "PRODEV" })).toEqual([fragrance, local, imported]);
        expect(approverSignKeys({ kind: "DISCONTINUE" })).toEqual([fragrance, local, imported]);
    });
});
