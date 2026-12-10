import { describe, expect, test } from "bun:test";
import { AppError } from "../../lib/errors.js";
import { receivedSjOf } from "../../modules/application/qc/internal/qc.shared.js";

// bun run --cwd apps/api test src/test/qc/qc.shared.received-sj.test.ts
// BE-SEC-02 (be security review, 2026-12-10): a received incoming without its SJ data is a broken invariant. The helper
// throws a plain Error, so errorHandler logs it once and answers the generic 500 without the internal text.

describe("receivedSjOf (BE-SEC-02)", () => {
    test("BE-SEC-02: a missing SJ number or date throws a plain Error, not a hand-made AppError 500", () => {
        for (const broken of [{ sj_number: null, sj_date: new Date("2026-12-08") }, { sj_number: "SJ-1", sj_date: null }]) {
            let thrown: unknown;
            try {
                receivedSjOf(broken);
            } catch (error) {
                thrown = error;
            }
            expect(thrown).toBeInstanceOf(Error);
            expect(thrown).not.toBeInstanceOf(AppError);
        }
    });

    test("a received incoming with SJ number and date returns both", () => {
        const sjDate = new Date("2026-12-08");
        expect(receivedSjOf({ sj_number: "SJ-1", sj_date: sjDate })).toEqual({ sj_number: "SJ-1", sj_date: sjDate });
    });
});
