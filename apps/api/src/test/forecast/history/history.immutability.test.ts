import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import type { ForecastSetting } from "@prisma/client";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_SUPERADMIN_ID } from "../../setup.js";
import { ResponseForecastHistorySchema, ResponseForecastHistoryRowsSchema, type ForecastHistoryCompleteContextDTO } from "@erp/shared/forecast/history/history.schema";
import { getForecastLive } from "../../../modules/application/forecast/internal/forecast.read.shared.js";
import { getForecastRmLive } from "../../../modules/application/forecast/rm/internal/rm-forecast.read.shared.js";

const PREFIX = "HIMM-";
const ACTOR = "history-matrix@test.local";
const ANCHOR = { month: 11, year: 2098 };
const NEXT = { month: 1, year: 2099 };
const HORIZON = 5;
const period = (offset: number) => { const index = ANCHOR.year * 12 + ANCHOR.month - 1 + offset; return { month: index % 12 + 1, year: Math.floor(index / 12) }; };
const date = (month: number, year: number) => new Date(Date.UTC(year, month - 1, 1));
let token: string;
let originalSetting: ForecastSetting | null;

async function cleanup() {
  await prisma.forecastArchive.deleteMany({ where: { year: ANCHOR.year, month: ANCHOR.month } });
  await prisma.forecastPeriodGate.deleteMany({ where: { year: ANCHOR.year, month: ANCHOR.month } });
  const rms = await prisma.rawMaterial.findMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } }, select: { id: true } });
  const rmIds = rms.map(row => row.id);
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { work_order: { rm_id: { in: rmIds } } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.purchaseOrder.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.fGRecipeItem.deleteMany({ where: { rm_id: { in: rmIds } } });
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: PREFIX } } });
  await prisma.rawMaterial.deleteMany({ where: { id: { in: rmIds } } });
  await prisma.supplier.deleteMany({ where: { slug: { startsWith: PREFIX.toLowerCase() } } });
  await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
}
beforeAll(async () => {
  originalSetting = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
  token = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: ACTOR });
});
beforeEach(async () => {
  await cleanup();
  await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1, fg_forecast_active: true }, update: { fg_forecast_active: true, sales_history_months: 3, safety_window_months: 4 } });
});
afterEach(cleanup);
afterAll(async () => {
  if (!originalSetting) await prisma.forecastSetting.deleteMany({ where: { id: 1 } });
  else await prisma.forecastSetting.update({ where: { id: 1 }, data: {
    use_lead_time: originalSetting.use_lead_time, forecast_method: originalSetting.forecast_method,
    fg_forecast_active: originalSetting.fg_forecast_active, sales_history_months: originalSetting.sales_history_months,
    safety_window_months: originalSetting.safety_window_months, auto_selection_metric: originalSetting.auto_selection_metric,
    auto_mape_threshold: originalSetting.auto_mape_threshold, use_size_calc_default: originalSetting.use_size_calc_default,
    updated_by: originalSetting.updated_by,
  } });
});

const headers = () => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
async function readJson(path: string): Promise<unknown> {
  const response = await app.request(`/api/app/forecast${path}`, { headers: headers() });
  expect(response.status).toBe(200);
  const body: { data: unknown } = await response.json();
  return body.data;
}
async function readCsv(path: string): Promise<string> {
  const response = await app.request(`/api/app/forecast${path}`, { headers: headers() });
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toContain("text/csv");
  return response.text();
}

export async function seedHistoryFixture() {
  const general = await prisma.finishGood.create({ data: { code: `${PREFIX}GENERAL`, slug: `${PREFIX}general`.toLowerCase(), name: "Matrix General", status: "ACTIVE" } });
  const others = await prisma.finishGood.create({ data: { code: `${PREFIX}OTHERS`, slug: `${PREFIX}others`.toLowerCase(), name: "Matrix Others", status: "ACTIVE", is_others: true } });
  const channel = await prisma.issuanceChannel.create({ data: { code: `${PREFIX}ACT`, name: "Matrix Sales", created_by: ACTOR } });
  for (const fg of [general, others]) {
    for (let offset = 0; offset < HORIZON; offset++) {
      const p = period(offset);
      await prisma.forecast.create({ data: { fg_id: fg.id, ...p, base_forecast: 100 + offset * 20, final_forecast: 100 + offset * 20, need_produce: 100 + offset * 20, status: "DRAFT", forecast_for: date(p.month, p.year), generated_in: date(ANCHOR.month, ANCHOR.year) } });
    }
    for (const p of [ANCHOR, NEXT]) await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: `${PREFIX}LOC`, period_month: date(p.month, p.year), qty: 40, qty_before: 40 } });
    for (const month of [8, 9, 10]) await prisma.fGIssuance.create({ data: { fg_id: fg.id, channel_id: channel.id, month, year: ANCHOR.year, qty: month * 10, created_by: ACTOR } });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: fg.id, lead_time: 15, z_value: 1.65, safety_percentage: 10 } });
  }
  await prisma.fGRecipe.create({ data: { fg_id: general.id } });
  const groups = ["FFO", "FP_IMPORT", "FP_LOCAL", "HIDDEN", "UNRESOLVED"] as const;
  const materials = [];
  const suppliers = [];
  for (const [index, group] of groups.entries()) {
    const rm = await prisma.rawMaterial.create({ data: { slug: `${PREFIX}${group}`.toLowerCase(), barcode: `${PREFIX}${group}`, name: `Matrix ${group}`, min_stock: 5 } });
    materials.push({ ...rm, group });
    await prisma.fGRecipeItem.create({ data: { fg_id: general.id, rm_id: rm.id, quantity: index + 1 } });
    if (group !== "UNRESOLVED") {
      const supplier = await prisma.supplier.create({ data: { code: `${PREFIX}${index}`, slug: `${PREFIX}sup-${index}`.toLowerCase(), name: `Matrix supplier ${index}`, source: group === "FP_IMPORT" ? "IMPORT" : "LOCAL", is_fragrance: group === "FFO" } });
      suppliers.push(supplier);
      await prisma.supplierMaterial.create({ data: { supplier_id: supplier.id, raw_material_id: rm.id, unit_price: 10, min_buy: 5, lead_time: 10 + index, is_preferred: true } });
    }
    for (const p of [ANCHOR, NEXT]) await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: `${PREFIX}LOC`, period_month: date(p.month, p.year), qty: 15 } });
    for (const month of [8, 9, 10]) await prisma.rMIssuance.create({ data: { rm_id: rm.id, channel_id: channel.id, month, year: ANCHOR.year, qty: month * (index + 1), created_by: ACTOR } });
    await prisma.rawMaterialForecastParam.create({ data: { rm_id: rm.id, total_need_horizon: 3, safety_percentage: 10, z_value: 1.65 } });
    await prisma.rMWorkOrder.create({ data: { rm_id: rm.id, ...ANCHOR, quantity: 20, status: "DRAFT", hidden_at: group === "HIDDEN" ? new Date("2098-11-01T00:00:00Z") : null, created_by: ACTOR } });
  }
  const first = materials[0]!;
  await prisma.rMNeedOverride.create({ data: { rm_id: first.id, ...ANCHOR, quantity: 0, created_by: ACTOR } });
  const po = await prisma.purchaseOrder.create({ data: { slug: `${PREFIX}po`.toLowerCase(), supplier_id: suppliers[0]!.id, source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, po_date: date(ANCHOR.month, ANCHOR.year), expected_delivery_date: date(12, ANCHOR.year), total_amount: 200, total_amount_idr: 200, created_by: ACTOR, updated_by: ACTOR } });
  const poItem = await prisma.purchaseOrderItem.create({ data: { slug: `${PREFIX}po-item`.toLowerCase(), po_id: po.id, rm_id: first.id, rm_name_snapshot: first.name, ordered_qty: 20, unit_price: 10, expected_delivery_date: date(12, ANCHOR.year) } });
  return { general, others, materials, suppliers, po, poItem };
}
type Fixture = Awaited<ReturnType<typeof seedHistoryFixture>>;

export async function finalizeFixture() {
  const archives: ForecastHistoryCompleteContextDTO[] = [];
  for (const [path, scope] of [["/finalize", "FG_GENERAL"], ["/others/finalize", "FG_OTHERS"], ["/rm/finalize", "RM"]] as const) {
    const response = await app.request(`/api/app/forecast${path}`, { method: "PATCH", headers: headers(), body: JSON.stringify({ ...ANCHOR, horizon: HORIZON, ...(scope === "RM" ? { po_months: 4 } : {}) }) });
    expect(response.status).toBe(200);
    const context = ResponseForecastHistorySchema.parse(await readJson(`/history/period?scope=${scope}&month=${ANCHOR.month}&year=${ANCHOR.year}`));
    if (context.state !== "COMPLETE") throw new Error("HTTP finalize did not publish complete archive");
    expect(context.horizon).toBe(HORIZON);
    if (scope === "RM") expect(context.po_months).toBe(4);
    archives.push(context);
  }
  return archives;
}

export async function readFixtureSurfaces(archives: ForecastHistoryCompleteContextDTO[]) {
  const surfaces = [];
  for (const archive of archives) {
    const base = `/history/${archive.archive_id}`;
    const rows = ResponseForecastHistoryRowsSchema.parse(await readJson(`${base}/rows?take=500`));
    const fixtureRows = rows.items.filter(row => row.slug?.startsWith(PREFIX.toLowerCase()));
    const details = [];
    for (const row of fixtureRows) {
      details.push(await readJson(`${base}/rows/${row.entity_key}`));
      if (row.slug) details.push(await readJson(`${archive.scope === "RM" ? "/rm" : ""}/${row.slug}?month=${ANCHOR.month}&year=${ANCHOR.year}&horizon=1`));
    }
    const ordinary = archive.scope === "RM" ? `/rm?search=${PREFIX}&visibility=ALL` : `?search=${PREFIX}&is_others=${archive.scope === "FG_OTHERS"}`;
    const list = await readJson(`${ordinary}&start_month=${ANCHOR.month}&start_year=${ANCHOR.year}&horizon=1&take=500`);
    const columns = archive.scope === "RM" ? "rm_code,rm_name,forecast-values,safety_stock,total_need,recommendation,open_po_monthly,workorder" : "fg_code,fg_name,forecast-values,safety_stock,total_forecast,current_stock,need_produce";
    const csv = await readCsv(`${base}/export?search=${PREFIX}&export_columns=${encodeURIComponent(columns)}`);
    const grouped = [];
    if (archive.scope === "RM") for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL"] as const) grouped.push({ group, rows: await readJson(`${base}/rows?group=${group}`), csv: await readCsv(`${base}/export?group=${group}&export_columns=rm_code,total_need,recommendation`) });
    surfaces.push({ context: await readJson(base), rows, details, list, csv, grouped });
  }
  return surfaces;
}

export async function readNextPeriod() {
  const query = { start_month: NEXT.month, start_year: NEXT.year, horizon: 3, search: PREFIX, take: 500 };
  const fg = await getForecastLive(prisma, { ...query, is_others: false });
  const rm = await getForecastRmLive(prisma, query);
  return { fg, rm };
}

export async function mutateLiveFixture(fixture: Fixture) {
  await prisma.forecastSetting.update({ where: { id: 1 }, data: { fg_forecast_active: false, sales_history_months: 6, safety_window_months: 8, use_lead_time: true } });
  await prisma.finishGood.update({ where: { id: fixture.general.id }, data: { name: "Changed General", code: `${PREFIX}NEW-GENERAL`, slug: `${PREFIX}renamed`.toLowerCase(), status: "FAVOURITE" } });
  await prisma.finishGood.update({ where: { id: fixture.others.id }, data: { deleted_at: new Date(), status: "DISCONTINUE" } });
  await prisma.forecast.updateMany({ where: { fg_id: fixture.general.id, ...NEXT }, data: { base_forecast: 999, final_forecast: 999, need_produce: 999 } });
  await prisma.finishGoodForecastParam.update({ where: { fg_id: fixture.general.id }, data: { z_value: 2.5, lead_time: 60, safety_percentage: 40 } });
  await prisma.fGStock.updateMany({ where: { fg_id: fixture.general.id }, data: { qty: 777, qty_before: 777 } });
  await prisma.fGIssuance.updateMany({ where: { fg_id: fixture.general.id }, data: { qty: 999 } });
  await prisma.fGRecipeItem.updateMany({ where: { fg_id: fixture.general.id }, data: { quantity: 9, use_size_calc: true } });
  for (const supplier of fixture.suppliers) await prisma.supplier.update({ where: { id: supplier.id }, data: { is_fragrance: !supplier.is_fragrance, source: supplier.source === "LOCAL" ? "IMPORT" : "LOCAL" } });
  await prisma.supplierMaterial.updateMany({ where: { raw_material_id: { in: fixture.materials.map(row => row.id) } }, data: { min_buy: 555, lead_time: 90, is_preferred: false } });
  for (const rm of fixture.materials) {
    await prisma.rawMaterial.update({ where: { id: rm.id }, data: { name: `Changed ${rm.group}`, is_others: rm.group === "FP_IMPORT", deleted_at: rm.group === "FP_LOCAL" ? new Date() : null } });
    await prisma.rMStock.updateMany({ where: { rm_id: rm.id }, data: { qty: 888 } });
    await prisma.rMIssuance.updateMany({ where: { rm_id: rm.id }, data: { qty: 444 } });
    await prisma.rawMaterialForecastParam.update({ where: { rm_id: rm.id }, data: { total_need_horizon: 1, safety_percentage: 50, z_value: 2 } });
    await prisma.rMWorkOrder.updateMany({ where: { rm_id: rm.id }, data: { quantity: 777, status: "APPROVED", hidden_at: null } });
  }
  await prisma.rMNeedOverride.updateMany({ where: { rm_id: fixture.materials[0]!.id }, data: { quantity: 333 } });
  await prisma.purchaseOrder.update({ where: { id: fixture.po.id }, data: { status: "CANCELLED" } });
  await prisma.purchaseOrderItem.update({ where: { id: fixture.poItem.id }, data: { ordered_qty: 999, cancelled_qty: 999 } });
}

test("HTTP finalized FG/Others/RM archives preserve all captured surfaces across source changes", async () => {
  const fixture = await seedHistoryFixture();
  const liveBefore = await readNextPeriod();
  const archives = await finalizeFixture();
  const before = await readFixtureSurfaces(archives);
  const rm = before.find(surface => ResponseForecastHistorySchema.parse(surface.context).scope === "RM")!;
  for (const group of ["FFO", "FP_IMPORT", "FP_LOCAL"]) expect(rm.rows.items.some(row => row.supplier_group === group)).toBe(true);
  expect(rm.rows.items.some(row => row.hidden)).toBe(true);
  expect(rm.rows.items.some(row => row.supplier_group === null)).toBe(true);
  const first = rm.rows.items.find(row => row.entity_key === fixture.materials[0]!.id)!;
  expect(first.payload.kind).toBe("RM");
  if (first.payload.kind === "RM") {
    expect(first.payload.forecast.planning?.monthly[0]?.effective_need).toBe(0);
    expect(first.payload.forecast.planning?.monthly.at(-1)).toMatchObject({ month: 3, year: 2099 });
  }
  expect(first.provenance.po_details?.length).toBeGreaterThan(0);
  expect(first.provenance.recipe_lines?.length).toBeGreaterThan(0);
  expect(first.provenance.work_order?.quantity).toBe(20);
  await mutateLiveFixture(fixture);
  const liveAfter = await readNextPeriod();
  expect(liveAfter.fg).not.toEqual(liveBefore.fg);
  expect(liveAfter.rm).not.toEqual(liveBefore.rm);
  expect(liveAfter.fg.items.find(row => row.fg_slug === `${PREFIX}renamed`.toLowerCase())?.fg_name).toBe("Changed General");
  expect(liveAfter.rm.items.some(row => row.rm_slug === fixture.materials[2]!.slug)).toBe(false);
  expect(await readFixtureSurfaces(archives)).toEqual(before);
});

test("new masters after finalization never join saved membership; deleted masters retain captured slugs", async () => {
  const fixture = await seedHistoryFixture();
  const archives = await finalizeFixture();
  const before = await readFixtureSurfaces(archives);
  await prisma.finishGood.create({ data: { code: `${PREFIX}NEW`, slug: `${PREFIX}new`.toLowerCase(), name: "Post archive FG", status: "ACTIVE" } });
  await prisma.rawMaterial.create({ data: { slug: `${PREFIX}new-rm`.toLowerCase(), name: "Post archive RM" } });
  await prisma.finishGood.delete({ where: { id: fixture.others.id } });
  expect(await readFixtureSurfaces(archives)).toEqual(before);
});
