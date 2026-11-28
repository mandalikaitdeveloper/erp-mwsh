import { describe, expect, it } from "vitest";
import { isTransferPreparer } from "@/features/warehouse/transfer/transfer-preparer";

const actor = (id: string) => ({ id, email: `${id}@erp.local`, name: id });
const event = (action: string, id: string) => ({ action, actor: actor(id) });

describe("isTransferPreparer (BR6 mirror, UX only)", () => {
    it("is true for the actor of a PREPARE or REQUEST_SEND event", () => {
        expect(isTransferPreparer({ timeline: [event("CREATE", "a"), event("PREPARE", "b")] }, "b")).toBe(true);
        expect(isTransferPreparer({ timeline: [event("REQUEST_SEND", "c")] }, "c")).toBe(true);
    });

    it("is false for an actor of other events only", () => {
        expect(isTransferPreparer({ timeline: [event("CREATE", "a"), event("SUBMIT", "a"), event("PREPARE", "b")] }, "a")).toBe(false);
    });

    it("is false without a user or a timeline", () => {
        expect(isTransferPreparer({ timeline: [event("PREPARE", "b")] }, undefined)).toBe(false);
        expect(isTransferPreparer({ timeline: undefined }, "b")).toBe(false);
    });
});
