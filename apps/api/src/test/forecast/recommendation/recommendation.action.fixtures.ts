import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import {
  loadUnitContent, type SignOffUnit,
} from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { computeRecommendationState } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { unitShape } from "../../fixtures/recommendation-units.js";
import { postJson } from "../sign-off/sign-off.route-helpers.js";
import { ACTOR, createItemRm } from "../sign-off/sign-off.fixtures.js";
import { BASE } from "./recommendation.fixtures.js";

// Shared helpers of the T31 tests (be-core: POST reject and POST confirm-empty). Both endpoints take a list of units, answer one
// result per unit, and share the 2000-WO bound of a request of several units, so the helpers of the heavy cases live here.

/** The `unit` object of a request body (api.md → Request and response shape). */
export const unitBody = (unit: SignOffUnit) => ({
  kind: unit.scope,
  key: unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE",
  month: unit.month,
  year: unit.year,
});

export const postAction = async (action: "reject" | "confirm-empty", body: unknown, token?: string): Promise<Response> =>
  postJson(`${BASE}/${action}`, body, token);

export const fingerprintNow = async (unit: SignOffUnit): Promise<string> => (await loadUnitContent(prisma, unit)).fingerprint;
export const lifecycleNow = async (unit: SignOffUnit): Promise<string | null> => (await computeRecommendationState(prisma, unit)).lifecycleId;
export const stageNow = async (unit: SignOffUnit) => (await computeRecommendationState(prisma, unit)).approvalStage;
export const rowsOf = (unit: SignOffUnit) => prisma.recommendationSignOff.findMany({ where: unitShape(unit), orderBy: { seq: "asc" } });
export const actionRowsOf = (key: string) => prisma.recommendationActionRequest.findMany({ where: { idempotency_key: key } });
export const logsContaining = (text: string) => prisma.loggingActivity.findMany({ where: { description: { contains: text } } });

/** The rows of a unit as `[role, end_reason, ended]`, in the order of `seq`: the compact form for "nothing changed" checks. */
export const shapeOf = async (unit: SignOffUnit): Promise<Array<[string, string | null, boolean]>> =>
  (await rowsOf(unit)).map((row) => [row.role, row.end_reason, row.ended_at !== null]);

let bulkCounter = 0;
/**
 * `count` RM items without a supplier: the category fallback puts their General WOs in FP_IMPORT. They are made in one statement,
 * so a case with 2000 WOs stays fast. The "WOSG-" prefix lets `cleanupRecommendationFlow` remove them.
 */
export async function createBulkItems(count: number): Promise<string[]> {
  bulkCounter += 1;
  const tag = `T31B${bulkCounter}`;
  const sample = await createItemRm(`${tag}-0`, "NONE");
  const base = await prisma.item.findUniqueOrThrow({ where: { id: sample.id }, select: { category_id: true, unit_id: true } });
  const rest = await prisma.item.createManyAndReturn({
    data: Array.from({ length: count - 1 }, (_, index) => ({
      sku: `WOSG-${tag}-${index + 1}`, type: "RM" as const, name: `WOSG bulk ${tag} ${index + 1}`,
      category_id: base.category_id, unit_id: base.unit_id, updated_by: ACTOR,
    })),
    select: { id: true },
  });
  return [sample.id, ...rest.map((row) => row.id)];
}

/** One WO per item in a Discontinue or FP_IMPORT unit, written in one statement. */
export async function createBulkWorkOrders(itemIds: readonly string[], unit: SignOffUnit, quantity: number): Promise<number[]> {
  if (unit.scope === "PRODEV") throw new Error("the bulk helper builds Discontinue and General units only");
  const rows = await prisma.rMWorkOrder.createManyAndReturn({
    data: itemIds.map((itemId) => ({
      item_id: itemId, item_type: "RM" as const, source: unit.scope === "DISCONTINUE" ? ("DISCONTINUE" as const) : ("GENERAL" as const),
      month: unit.month, year: unit.year, quantity: new Prisma.Decimal(quantity), status: "DRAFT" as const, created_by: ACTOR, updated_by: ACTOR,
    })),
    select: { id: true },
  });
  return rows.map((row) => row.id);
}

/**
 * `count` unit entries with valid, unique unit keys in one month: each is a Prodev unit with its own random Projection id, so
 * only the list length can make the schema refuse the list (QA1-F1). The Projections do not exist; a request that passes the
 * validation answers 404, not 400. `extra` adds the endpoint field (`maker_sign_off_id` or `lifecycle_id`).
 */
export const uniqueUnitEntries = (count: number, extra: () => Record<string, unknown>, month = 1, year = 2066) =>
  Array.from({ length: count }, () => ({
    unit: { kind: "PRODEV", key: crypto.randomUUID(), month, year },
    fingerprint: "a".repeat(64),
    ...extra(),
  }));

/** The `details` of a 400 body: the zod issues of the schema, as `[path, code]` pairs. */
export const issuePathsOf = async (res: Response): Promise<Array<[string, string]>> =>
  ((await res.json()) as { details?: Array<{ path: Array<string | number>; code: string }> }).details
    ?.map((issue) => [issue.path.join("."), issue.code] as [string, string]) ?? [];
