import { describe, expect, it } from "vitest";
import { createQCIdempotencyTracker } from "@/features/qc/incoming/qc-mutation";

const sequence = () => {
    let n = 0;
    return () => `key-${++n}`;
};

describe("createQCIdempotencyTracker", () => {
    it("reuses the pending key when the same payload is retried after a failure", () => {
        const tracker = createQCIdempotencyTracker(sequence());

        const first = tracker.keyFor({ slug: "inc-1", body: { expected_version: 3, reason: "Batal" } });
        const retry = tracker.keyFor({ slug: "inc-1", body: { expected_version: 3, reason: "Batal" } });

        expect(first).toBe("key-1");
        expect(retry).toBe("key-1");
    });

    it("treats object key order as the same payload", () => {
        const tracker = createQCIdempotencyTracker(sequence());

        tracker.keyFor({ body: { reason: "Batal", expected_version: 3 }, slug: "inc-1" });

        expect(tracker.keyFor({ slug: "inc-1", body: { expected_version: 3, reason: "Batal" } })).toBe("key-1");
    });

    it("starts a new key when the payload changes (for example a reload after 409 gives a new version)", () => {
        const tracker = createQCIdempotencyTracker(sequence());

        tracker.keyFor({ slug: "inc-1", body: { expected_version: 3 } });

        expect(tracker.keyFor({ slug: "inc-1", body: { expected_version: 4 } })).toBe("key-2");
    });

    it("starts a new key for the next action after a success settles the pending one", () => {
        const tracker = createQCIdempotencyTracker(sequence());

        tracker.keyFor({ slug: "iss-1", body: { qty: 1 } });
        tracker.settle();

        expect(tracker.keyFor({ slug: "iss-1", body: { qty: 1 } })).toBe("key-2");
    });

    it("uses the proposed key for a new action and keeps the first key when a retry proposes another", () => {
        const tracker = createQCIdempotencyTracker(sequence());

        const first = tracker.keyFor({ title: "Foto" }, "caller-a");
        const retry = tracker.keyFor({ title: "Foto" }, "caller-b");

        expect(first).toBe("caller-a");
        expect(retry).toBe("caller-a");
    });

    it("identifies a File by name, size, type and last change, not by reference", () => {
        const tracker = createQCIdempotencyTracker(sequence());
        const a = new File(["abc"], "sj.pdf", { type: "application/pdf", lastModified: 1 });
        const sameFile = new File(["abc"], "sj.pdf", { type: "application/pdf", lastModified: 1 });
        const otherFile = new File(["abcd"], "sj.pdf", { type: "application/pdf", lastModified: 1 });

        tracker.keyFor({ file: a });

        expect(tracker.keyFor({ file: sameFile })).toBe("key-1");
        expect(tracker.keyFor({ file: otherFile })).toBe("key-2");
    });

    it("generates UUID v4 keys by default", () => {
        const tracker = createQCIdempotencyTracker();

        expect(tracker.keyFor({ slug: "hdo-1" })).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
});
