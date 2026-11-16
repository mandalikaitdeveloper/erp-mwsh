import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { logger } from "../../lib/logger.js";
import * as fgQueue from "../../queues/fg-sheet.queue.js";
import * as rmQueue from "../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { enqueueItemSheetSync } from "../../modules/application/inventory/shared/item-sheet.shared.js";

// J02/G06: the sheet enqueue runs after the commit and is not awaited; its failure is logged, never an
// unhandled rejection and never rethrown into the committed request.

const fgSpy = spyOn(fgQueue, "enqueueFGSheetSync");
const rmSpy = spyOn(rmQueue, "enqueueRMSheetSync");
const errorSpy = spyOn(logger, "error");
const unhandled: unknown[] = [];
const onUnhandled = (reason: unknown) => { unhandled.push(reason); };

beforeEach(() => {
    unhandled.length = 0;
    process.on("unhandledRejection", onUnhandled);
    errorSpy.mockClear();
    errorSpy.mockImplementation((() => logger) as never);
});
afterEach(() => process.off("unhandledRejection", onUnhandled));
afterAll(() => {
    fgSpy.mockRestore();
    rmSpy.mockRestore();
    errorSpy.mockRestore();
});

describe("enqueueItemSheetSync failure", () => {
    test("a rejected FG and RM enqueue is logged and does not escape", async () => {
        fgSpy.mockRejectedValue(new Error("fg queue down"));
        rmSpy.mockRejectedValue(new Error("rm queue down"));

        expect(() => enqueueItemSheetSync({ id: "item-1", slug: "item-1" }, { fg_role: false, rm_role: false }, { fg_role: true, rm_role: true })).not.toThrow();
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(unhandled).toEqual([]);
        expect(errorSpy).toHaveBeenCalledTimes(2);
    });
});
