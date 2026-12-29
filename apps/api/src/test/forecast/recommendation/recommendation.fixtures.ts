import { Prisma } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { fingerprintOf, workOrderTuple, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { cleanupRecommendationFlow } from "../sign-off/recommendation-flow.fixtures.js";
import { SUPPLIER_PREFIX } from "../../purchase/po/candidates/prodev-source.fixture.js";

// Shared helpers of the T27 tests (be-core, recommendation approval): tokens, URLs, and the cleanup of the rows that the
// unit reads need on top of `cleanupRecommendationFlow`. Every unit of these files sits in a year of its own, far from
// the periods of the other test files, because a unit covers the whole month.
export const BASE = "/api/app/forecast/recommendation";
export const ACTOR_EMAIL = "recommendation.t27@wosg.test";

export const KEY = {
  read: "forecast:rm:read",
  prodevRead: "prodev:read",
  submit: "forecast:rm:submit",
  approve: "forecast:rm:approve",
  purchaseEstimateRead: "forecast:rm:purchase-estimate:read",
} as const;

export const tokenWith = (perms: string[]) =>
  encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR_EMAIL });

export const get = async (path: string, token?: string): Promise<Response> =>
  app.request(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

export const unitUrl = (unit: SignOffUnit): string => {
  const key = unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE";
  return `${BASE}/unit?kind=${unit.scope}&key=${key}&month=${unit.month}&year=${unit.year}`;
};

export const unitsUrl = (months: string, extra: Record<string, string> = {}): string =>
  `${BASE}/units?${new URLSearchParams({ months, ...extra }).toString()}`;

export const dataOf = async <T>(res: Response): Promise<T> => ((await res.json()) as { data: T }).data;
export const codeOf = async (res: Response): Promise<string | undefined> => ((await res.json()) as { code?: string }).code;

/**
 * The shape of a statement: the text up to its first WHERE, with the parameter numbers folded. The WHERE clause of a batch
 * statement grows with the number of units (one OR branch per unit) and the IN lists grow with the rows, so two runs with other
 * row counts compare by the part before it: the same statement must run the same number of times (D09).
 */
export const normalizeStatement = (text: string): string =>
  (text.replace(/\s+/g, " ").split(" WHERE ")[0] ?? "").replace(/\$\d+/g, "$").replace(/\$(?:\s*,\s*\$)+/g, "$").trim();

/** The fingerprint of a legacy unit: the four-field tuple, no Priority (data.md → Fingerprint). A legacy sign-off is VALID only against it. */
export const legacyFingerprintOf = (rows: Array<{ id: number; itemId: string; quantity: number }>): string =>
  fingerprintOf(rows.map((row) => workOrderTuple(row.id, row.itemId, row.quantity)));

/** Statement text → how many times it ran, for the "same count per statement" checks (D09). */
export const countByStatement = (statements: readonly string[]): Record<string, number> => {
  const counts: Record<string, number> = {};
  for (const text of statements) {
    const key = normalizeStatement(text);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
};

/** An item forecast row with a status; FINALIZED freezes the WO period of the item (BR9). */
export async function setForecastStatus(item: { id: string }, month: number, year: number, status: "DRAFT" | "FINALIZED") {
  const forecastFor = new Date(Date.UTC(year, month - 1, 1));
  return prisma.rMForecast.create({
    data: {
      item_id: item.id, item_type: "RM", month, year, base_forecast: 1, final_forecast: 1, forecast_for: forecastFor,
      generated_in: forecastFor, status, updated_by: ACTOR_EMAIL,
    },
  });
}

/** Sets the Priority of Work Orders, written directly. */
export const setPriority = (workOrderIds: number[], priority: "PRIORITY" | "NON_PRIORITY") =>
  prisma.rMWorkOrder.updateMany({ where: { id: { in: workOrderIds } }, data: { priority, version: { increment: 1 } } });

/**
 * The valid exchange-rate snapshots (every rate positive) made invalid for one test, and put back after it. The RATE_MISSING
 * cause depends on "no valid snapshot", so the test must not see a snapshot that another file left behind.
 */
export async function withoutValidRateSnapshot<T>(run: () => Promise<T>): Promise<T> {
  const valid = await prisma.exchangeRateHistory.findMany({
    where: { usd_sell: { gt: 0 }, cny_sell: { gt: 0 }, eur_sell: { gt: 0 }, jpy_sell: { gt: 0 } },
  });
  await prisma.exchangeRateHistory.updateMany({ where: { id: { in: valid.map((row) => row.id) } }, data: { usd_sell: new Prisma.Decimal(0) } });
  try {
    return await run();
  } finally {
    for (const row of valid) await prisma.exchangeRateHistory.update({ where: { id: row.id }, data: { usd_sell: row.usd_sell } });
  }
}

/** One valid exchange-rate snapshot, for the "rate exists" cases. `removeValidSnapshot` deletes it again. */
export async function createValidRateSnapshot() {
  return prisma.exchangeRateHistory.create({
    data: {
      usd_sell: new Prisma.Decimal(16000), cny_sell: new Prisma.Decimal(2200), eur_sell: new Prisma.Decimal(17500),
      jpy_sell: new Prisma.Decimal(110), fetched_at: new Date("2099-01-01T00:00:00.000Z"),
    },
  });
}
export const removeValidSnapshot = (id: string) => prisma.exchangeRateHistory.deleteMany({ where: { id } });

/**
 * The cleanup of every T27 file. The PO rows of `createPoLine` restrict the WOs, and the General WOs of these tests belong to
 * "WOSG-" items that `cleanupSignOff` deletes before the Purchase fixture cleanup runs, so the PO rows go first. The item
 * forecast rows restrict the items, so they go before the flow cleanup too.
 */
export async function cleanupT27(): Promise<void> {
  const mine = { supplier: { slug: { startsWith: SUPPLIER_PREFIX } } };
  await prisma.rMForecast.deleteMany({ where: { item: { OR: [{ sku: { startsWith: "WOSG-" } }, { sku: { contains: "PRDV" } }] } } });
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mine } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mine } });
  await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: mine } });
  await prisma.purchaseOrder.deleteMany({ where: mine });
  await cleanupRecommendationFlow();
}
