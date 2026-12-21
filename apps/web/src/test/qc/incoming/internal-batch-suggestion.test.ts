import { describe, expect, it } from "vitest";
import {
    fieldTarget,
    initialSuggestionState,
    suggestionTransition as next,
    type SuggestionState,
} from "@/features/qc/incoming/internal-batch-suggestion";

// Review fe r4 (F1, F2; BR57–BR59, AC79–AC81): every state of "Nomor tanpa batch" and each transition between them.
const KEY = "key-2026-12-21";
const OTHER = "key-2027-01-02";
const SCOPE = "scope-a";
const ANSWER = { number: "SJ-2612-IMP-003", stored: false };

const state = (overrides: Partial<SuggestionState> = {}): SuggestionState =>
    ({ ...initialSuggestionState(SCOPE, false), key: KEY, ...overrides });
const loading = (overrides: Partial<SuggestionState> = {}) => state({ phase: "active", activationId: 4, read: { status: "loading" }, ...overrides });
const answered = (overrides: Partial<SuggestionState> = {}) =>
    state({ phase: "active", activationId: 4, read: { status: "answered", answer: { number: "SJ-2612-IMP-001", stored: false } }, ...overrides });
const failed = (overrides: Partial<SuggestionState> = {}) => state({ phase: "active", activationId: 4, read: { status: "failed" }, ...overrides });

describe("initialSuggestionState", () => {
    it("starts inactive with no read; a field that has a value at the mount counts as edited", () => {
        expect(initialSuggestionState(SCOPE, false))
            .toEqual({ phase: "inactive", activationId: 0, key: null, scope: SCOPE, read: { status: "idle" }, userEdited: false, pendingRefusal: null });
        expect(initialSuggestionState(SCOPE, true).userEdited).toBe(true);
    });
});

describe("show: the field is live and no attempt holds it", () => {
    it("inactive → a new activation that reads (first mark, a mark after an unmark, a reopen)", () => {
        expect(next(state({ activationId: 4 }), { type: "show", key: KEY, scope: SCOPE }))
            .toMatchObject({ phase: "active", activationId: 5, key: KEY, read: { status: "loading" } });
    });

    it("an uncheck and a recheck with the same key keep a pending refusal and the edit flag (F1)", () => {
        const s = state({ activationId: 4, userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" });
        expect(next(s, { type: "show", key: KEY, scope: SCOPE }))
            .toMatchObject({ phase: "active", activationId: 5, read: { status: "loading" }, userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" });
    });

    it.each([["loading", loading()], ["answered", answered()], ["failed", failed()]] as const)(
        "active (%s) with the same key changes nothing: no second read", (_read, s) => {
            expect(next(s, { type: "show", key: KEY, scope: SCOPE })).toBe(s);
        });

    it("a new date: a new activation that reads; the edit stays (AC79) and the pending refusal ends", () => {
        expect(next(failed({ userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "show", key: OTHER, scope: SCOPE }))
            .toMatchObject({ phase: "active", activationId: 5, key: OTHER, read: { status: "loading" }, userEdited: true, pendingRefusal: null });
    });

    it("a new session scope: a new activation that reads; the edit and the pending refusal end", () => {
        expect(next(answered({ userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "show", key: OTHER, scope: "scope-b" }))
            .toMatchObject({ phase: "active", activationId: 5, key: OTHER, scope: "scope-b", read: { status: "loading" }, userEdited: false, pendingRefusal: null });
    });

    it("held with an answer → the release keeps that activation and its answer: no read", () => {
        const s = answered({ phase: "held" });
        expect(next(s, { type: "show", key: KEY, scope: SCOPE })).toEqual({ ...s, phase: "active" });
    });

    it("held without an answer → the release is a new activation that reads", () => {
        expect(next(state({ phase: "held", activationId: 4 }), { type: "show", key: KEY, scope: SCOPE }))
            .toMatchObject({ phase: "active", activationId: 5, read: { status: "loading" } });
    });
});

describe("deactivate: no marked line, a close, an unmount", () => {
    it.each([["loading", loading()], ["answered", answered()], ["failed", failed()]] as const)(
        "active (%s) → inactive without a read; the flags stay for a recheck", (_read, s) => {
            const flagged = { ...s, userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" };
            expect(next(flagged, { type: "deactivate" }))
                .toEqual({ ...flagged, phase: "inactive", read: { status: "idle" } });
        });

    it("inactive stays as it is", () => {
        const s = state();
        expect(next(s, { type: "deactivate" })).toBe(s);
    });
});

describe("hold: an attempt holds the number it sent (FS12)", () => {
    it("loading → held without a read: the read before the send counts for nothing", () => {
        expect(next(loading(), { type: "hold", key: KEY })).toMatchObject({ phase: "held", activationId: 4, read: { status: "idle" } });
    });

    it("answered → held with the answer", () => {
        const s = answered();
        expect(next(s, { type: "hold", key: KEY })).toEqual({ ...s, phase: "held" });
    });

    it.each([["failed", failed()], ["inactive", state()]] as const)("%s → held without a read", (_from, s) => {
        expect(next(s, { type: "hold", key: KEY })).toMatchObject({ phase: "held", read: { status: "idle" } });
    });

    it("a new key while held drops the answer and the pending refusal", () => {
        expect(next(answered({ phase: "held", pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "hold", key: OTHER }))
            .toMatchObject({ phase: "held", key: OTHER, read: { status: "idle" }, pendingRefusal: null });
    });
});

describe("read: 'Coba Lagi' and the replacement read in the current activation", () => {
    it.each([["answered", answered()], ["failed", failed()]] as const)("%s → loading in the same activation", (_from, s) => {
        expect(next(s, { type: "read" })).toMatchObject({ phase: "active", activationId: 4, read: { status: "loading" } });
    });

    it.each([["loading", loading()], ["inactive", state()], ["held", answered({ phase: "held" })]] as const)(
        "%s changes nothing: a running read is reused, and no read starts outside an activation", (_from, s) => {
            expect(next(s, { type: "read" })).toBe(s);
        });
});

describe("refuse: QC_INTERNAL_BATCH_TAKEN", () => {
    it("active → the refused number is pending", () => {
        expect(next(answered({ userEdited: true }), { type: "refuse", number: "SJ-2612-IMP-GDG1" }))
            .toMatchObject({ read: { status: "answered" }, userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" });
    });

    it.each([["inactive", state()], ["held", answered({ phase: "held" })]] as const)("%s changes nothing", (_from, s) => {
        expect(next(s, { type: "refuse", number: "SJ-2612-IMP-GDG1" })).toBe(s);
    });
});

describe("answer and fail: the end of a read", () => {
    it("an answer of the current activation → answered", () => {
        expect(next(loading(), { type: "answer", activationId: 4, answer: ANSWER }))
            .toMatchObject({ read: { status: "answered", answer: ANSWER }, userEdited: false, pendingRefusal: null });
    });

    it("an answer with a pending refusal replaces the refused value: both flags end", () => {
        expect(next(loading({ userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "answer", activationId: 4, answer: ANSWER }))
            .toMatchObject({ read: { status: "answered", answer: ANSWER }, userEdited: false, pendingRefusal: null });
    });

    it("a failure of the current activation → failed; the pending refusal stays", () => {
        expect(next(loading({ pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "fail", activationId: 4 }))
            .toMatchObject({ read: { status: "failed" }, pendingRefusal: "SJ-2612-IMP-GDG1" });
    });

    it.each([
        ["another activation", loading(), 3],
        ["an inactive field", state({ activationId: 4 }), 4],
        ["a held attempt", state({ phase: "held", activationId: 4 }), 4],
        ["an answered read", answered(), 4],
    ] as const)("the end of a read for %s changes nothing", (_case, s, activationId) => {
        expect(next(s, { type: "answer", activationId, answer: ANSWER })).toBe(s);
        expect(next(s, { type: "fail", activationId })).toBe(s);
    });
});

describe("edit and reset", () => {
    it("an edit of the warehouse marks the field and ends a pending refusal", () => {
        expect(next(failed({ pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "edit" }))
            .toMatchObject({ read: { status: "failed" }, userEdited: true, pendingRefusal: null });
    });

    it.each([[false], [true]])("a reset of the form (edited %s) sets the flag and ends a pending refusal", (edited) => {
        expect(next(failed({ userEdited: !edited, pendingRefusal: "SJ-2612-IMP-GDG1" }), { type: "reset", edited }))
            .toMatchObject({ userEdited: edited, pendingRefusal: null });
    });
});

describe("fieldTarget: what goes into the field", () => {
    it.each([
        ["an untouched inactive field", state(), ""],
        ["an untouched field while the read runs", loading(), ""],
        ["an untouched field after a failed read", failed(), ""],
        ["an untouched field with an answer", answered(), "SJ-2612-IMP-001"],
        ["an untouched field with a null answer", answered({ read: { status: "answered", answer: { number: null, stored: false } } }), ""],
        ["an edited field", answered({ userEdited: true }), null],
        ["an edited field with a pending refusal", failed({ userEdited: true, pendingRefusal: "SJ-2612-IMP-GDG1" }), null],
        ["a held field", answered({ phase: "held" }), null],
        ["a held field without an answer", state({ phase: "held" }), null],
    ] as const)("%s → %s", (_case, s, target) => {
        expect(fieldTarget(s)).toBe(target);
    });
});
