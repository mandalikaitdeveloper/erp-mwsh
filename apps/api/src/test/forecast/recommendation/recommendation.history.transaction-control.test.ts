import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationHistoryListSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { loadHistoryPage } from "../../../modules/application/forecast/recommendation/recommendation.history.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { unitShape } from "../../fixtures/recommendation-units.js";
import { insertSignOffRow } from "../sign-off/recommendation-flow.fixtures.js";
import { cleanupT27 } from "./recommendation.fixtures.js";

// bun run --cwd apps/api test ./src/test/forecast/recommendation/recommendation.history.transaction-control.test.ts
// PU3 T8 (BR27; data.md → Unit event rows): the unit history maps the two new events with the note and the PO copy.
const UNIT: SignOffUnit = { scope: "RM_GROUP", group: "FFO", month: 4, year: 2061 };
const DECOY_YEAR = 2062;
const ACTOR = "history.pu3t8@wosg.test";
const at = (minutes: number): Date => new Date(Date.UTC(2061, 3, 1, 8, minutes, 0));

const cleanup = async (): Promise<void> => {
  await prisma.recommendationUnitEvent.deleteMany({ where: { year: { in: [UNIT.year, DECOY_YEAR] } } });
  await cleanupT27();
};
beforeEach(cleanup);
afterAll(cleanup);

/** The new events name an APPROVER row (CHECK recommendation_unit_events_po_event_check); an ended row of another year stands in. */
const approverId = async (month: number): Promise<string> =>
  (await insertSignOffRow({ scope: "DISCONTINUE", month, year: DECOY_YEAR }, { role: "APPROVER", fingerprint: "c".repeat(64), ended_at: at(0), ended_by: ACTOR, end_reason: "REVOKED" })).id;

const insertEvent = async (type: "DRAFT_PO_WO_RETURNED" | "DRAFT_PO_ADJUSTED", minutes: number, month: number, poSlug: string, note: string) =>
  prisma.recommendationUnitEvent.create({
    data: {
      ...unitShape(UNIT), event_type: type, occurred_at: at(minutes), actor_email: ACTOR, sign_off_id: await approverId(month),
      po_slug: poSlug, po_number: null, supplier_name: "Supplier PU3", note,
    },
  });

describe("unit history: the PU3 events", () => {
  test("maps DRAFT_PO_WO_RETURNED and DRAFT_PO_ADJUSTED with the note and the PO copy, newest first", async () => {
    await insertEvent("DRAFT_PO_WO_RETURNED", 1, 1, "draft-a", "Kuantitas WO salah");
    await insertEvent("DRAFT_PO_ADJUSTED", 2, 2, "draft-b", "Disesuaikan: 3 baris");

    const page = await prisma.$transaction((tx) => loadHistoryPage(tx, UNIT, [], 1, 20));
    const parsed = ResponseRecommendationHistoryListSchema.parse(JSON.parse(JSON.stringify(page)));

    expect(parsed.total).toBe(2);
    expect(parsed.items.map((row) => row.event)).toEqual(["DRAFT_PO_ADJUSTED", "DRAFT_PO_WO_RETURNED"]);
    expect(parsed.items[0]).toMatchObject({ po_slug: "draft-b", supplier_name: "Supplier PU3", note: "Disesuaikan: 3 baris", actor_email: ACTOR, unit_known: true, work_order_id: null });
    expect(parsed.items[1]).toMatchObject({ po_slug: "draft-a", supplier_name: "Supplier PU3", note: "Kuantitas WO salah", unit_known: true });
  });
});
