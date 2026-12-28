import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma, PrismaClient } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
  computeRecommendationStates, computeRecommendationStatesSnapshot, unitKeyOf,
} from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { setRecommendationStage } from "../../fixtures/recommendation-units.js";
import { createItemRm } from "./sign-off.fixtures.js";
import { cleanupRecommendationFlow, discontinueUnit, periodOf } from "./recommendation-flow.fixtures.js";

// B1-R1-F2 (be-basis CODE review r1, BR4, BR14b): an unlocked stage read runs its statements in one snapshot. The reader
// is paused after the content read; a writer then adds a WO and ends the empty confirmation in one committed
// transaction; the reader continues. Every unit is a Discontinue unit of 2074.
const YEAR = 2074;

beforeEach(cleanupRecommendationFlow);
afterAll(cleanupRecommendationFlow);

type Seen = { isolation: string; readOnly: string };

/** Wraps the `findMany` of the sign-off delegate so `before` runs once, right before the active-row read. */
const pauseBeforeActiveRows = <T extends object>(client: T, before: () => Promise<void>): T => {
  let paused = false;
  return new Proxy(client, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (key !== "recommendationSignOff") return typeof value === "function" ? value.bind(target) : value;
      return new Proxy(value as object, {
        get(model, method) {
          const original: unknown = Reflect.get(model, method, model);
          if (method !== "findMany" || typeof original !== "function") return original;
          return async (...args: unknown[]) => {
            if (!paused) { paused = true; await before(); }
            return Reflect.apply(original, model, args);
          };
        },
      });
    },
  });
};

/**
 * A client whose transaction pauses before the read of the active sign-off rows (the second step of the stage read, after
 * the content read). The pause records the isolation level and the read-only flag of that transaction, then runs `interleave`.
 */
const pausedClient = (interleave: () => Promise<void>, seen: Seen[]): PrismaClient =>
  new Proxy(prisma, {
    get(target, key) {
      if (key !== "$transaction") return Reflect.get(target, key, target);
      return (fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: Parameters<typeof target.$transaction>[1]) =>
        target.$transaction((tx) => fn(pauseBeforeActiveRows(tx, async () => {
          const [row] = await tx.$queryRaw<Array<{ iso: string; ro: string }>>`
            SELECT current_setting('transaction_isolation') AS iso, current_setting('transaction_read_only') AS ro`;
          seen.push({ isolation: row!.iso, readOnly: row!.ro });
          await interleave();
        })), options);
    },
  });

/** A unit CONFIRMED_EMPTY with no WO, and the commit that fills it (a WO of 25) and ends the confirmation. */
async function emptyUnitWithFill(month: number) {
  const unit = discontinueUnit(month, YEAR);
  const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY");
  const created = await createItemRm(`T17S${month}`, "NONE");
  const item = await prisma.item.findUniqueOrThrow({ where: { id: created.id }, select: { id: true, type: true } });
  const fill = async () => {
    await prisma.$transaction(async (tx) => {
      await tx.rMWorkOrder.create({
        data: { item_id: item.id, item_type: item.type,...periodOf(unit), quantity: 25, status: "DRAFT", source: "DISCONTINUE", created_by: "t17s@wosg.test", updated_by: "t17s@wosg.test" },
      });
      await tx.recommendationSignOff.update({ where: { id: approver!.id }, data: { ended_at: new Date(), ended_by: "t17s@wosg.test", end_reason: "EMPTY_ENDED" } });
    });
  };
  return { unit, fill };
}

describe("one snapshot for an unlocked stage read (B1-R1-F2)", () => {
  test("Given a WO fill and the end of an empty confirmation between two statements, then the snapshot reader returns the state before the commit as one whole", async () => {
    const { unit, fill } = await emptyUnitWithFill(1);
    const seen: Seen[] = [];

    const states = await computeRecommendationStatesSnapshot(pausedClient(fill, seen), [unit]);
    const state = states.get(unitKeyOf(unit))!;

    expect(seen).toEqual([{ isolation: "repeatable read", readOnly: "on" }]);
    expect(state).toMatchObject({ flow: "RECOMMENDATION", approvalStage: "CONFIRMED_EMPTY", hasPositiveWorkOrder: false, workOrderIds: [] });
    // After the commit, the next read sees the whole new state.
    const after = (await computeRecommendationStatesSnapshot(prisma, [unit])).get(unitKeyOf(unit))!;
    expect(after).toMatchObject({ approvalStage: "DRAFT", hasPositiveWorkOrder: true });
    expect(after.workOrderIds).toHaveLength(1);
  });

  test("Given the same interleave on the plain reader, then it returns a torn state (the reason of the wrapper)", async () => {
    const { unit, fill } = await emptyUnitWithFill(2);
    const tornClient = pauseBeforeActiveRows(prisma, fill) as unknown as Prisma.TransactionClient;

    const state = (await computeRecommendationStates(tornClient, [unit])).get(unitKeyOf(unit))!;

    expect(state).toMatchObject({ approvalStage: "DRAFT", hasPositiveWorkOrder: false, workOrderIds: [] });
  });

  test("Given an empty unit list, then the snapshot reader returns an empty map", async () => {
    expect((await computeRecommendationStatesSnapshot(prisma, [])).size).toBe(0);
  });
});
