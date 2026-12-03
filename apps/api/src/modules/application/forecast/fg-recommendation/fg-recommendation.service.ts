import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import { bomDecimalToNumber, convertFgAllocation, type BomLine } from "../../../../lib/planning/recipe-bom.utils.js";
import { BOM_ELIGIBLE_FG_STATUSES, loadBomProjection } from "../recipe/recipe-bom.shared.js";
import { QueryFgRecommendationSchema, type QueryFgRecommendationDTO, type ResponseFgRecommendationRowDTO } from "./fg-recommendation.schema.js";
import * as rmForecastService from "../rm/rm-forecast.service.js";
import type { QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { RequestFgRecommendationReportDTO, ResponseFgRecommendationReportDTO } from "./fg-recommendation.schema.js";
import { assertReportSize, assertSelectedMembership } from "../../../../lib/table-report.js";
import { ResponseFgRecommendationReportSchema } from "./fg-recommendation.schema.js";

const fgSelect = { id: true, slug: true, code: true, name: true, size: { select: { size: true } } } satisfies Prisma.FinishGoodSelect;
const makeRowId = (fg: string, rm?: string): string => rm === undefined ? `FG:${fg.length}:${fg}` : `PAIR:${fg.length}:${fg}${rm.length}:${rm}`;
const fgIdFromRowId = (rowId: string): string | null => {
  const placeholder = /^FG:(\d+):/.exec(rowId);
  if (placeholder) {
    const length = Number(placeholder[1]);
    const fgId = rowId.slice(placeholder[0].length);
    return length > 0 && fgId.length === length ? fgId : null;
  }
  const pair = /^PAIR:(\d+):/.exec(rowId);
  if (!pair) return null;
  const fgLength = Number(pair[1]);
  const fgStart = pair[0].length;
  const fgId = rowId.slice(fgStart, fgStart + fgLength);
  const rmLengthPrefix = rowId.slice(fgStart + fgLength);
  const rmPrefix = /^(\d+):/.exec(rmLengthPrefix);
  if (!rmPrefix || fgId.length !== fgLength) return null;
  const rmId = rmLengthPrefix.slice(rmPrefix[0].length);
  const rmLength = Number(rmPrefix[1]);
  return fgLength > 0 && rmLength > 0 && rmId.length === rmLength ? fgId : null;
};
const splitEvery = <T,>(items: readonly T[], count: number): T[][] => Array.from({ length: Math.ceil(items.length / count) }, (_, index) => items.slice(index * count, (index + 1) * count));

type ContributorFg = { id: string; code: string | null; name: string; size: { size: number } | null };
type Item = Prisma.FGRecipeItemGetPayload<{ select: { fg_id: true; rm_id: true; quantity: true; use_size_calc: true; rm: { select: { slug: true; code: true; name: true; unit: { select: { name: true } } } } } }>;

const readRmContext = async (slugs: string[], query: QueryFgRecommendationDTO) => {
  const now = new Date();
  const request = {
    start_month: query.start_month ?? now.getUTCMonth() + 1,
    start_year: query.start_year ?? now.getUTCFullYear(),
    month: query.start_month ?? now.getUTCMonth() + 1,
    year: query.start_year ?? now.getUTCFullYear(),
    horizon: query.horizon,
    po_months: query.po_months,
    page: 1,
    take: 500,
  } satisfies QueryForecastRmDTO;
  const result = [];
  for (const batch of splitEvery(slugs, 500)) result.push(...await rmForecastService.getBySlugs(request, batch));
  return result;
};

export const list = async (query: QueryFgRecommendationDTO, selectedFgIds?: readonly string[]): Promise<PaginatedResponse<ResponseFgRecommendationRowDTO, QueryFgRecommendationDTO>> => {
  const { skip, take } = GetPagination(query.page, query.take);
  const matchingFgIds = query.search ? await prisma.fGRecipeItem.groupBy({
    by: ["fg_id"],
    where: { rm: { deleted_at: null, OR: [{ code: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] } },
  }).then((items) => items.map((item) => item.fg_id)) : [];
  const where: Prisma.FinishGoodWhereInput = {
    deleted_at: null,
    status: { in: [...BOM_ELIGIBLE_FG_STATUSES] },
    ...(selectedFgIds ? { id: { in: [...selectedFgIds] } } : {}),
    ...(query.search ? { OR: [
      { code: { contains: query.search, mode: "insensitive" } },
      { name: { contains: query.search, mode: "insensitive" } },
      { id: { in: matchingFgIds } },
    ] } : {}),
  };
  const [total, fgs] = await Promise.all([
    prisma.finishGood.count({ where }),
    prisma.finishGood.findMany({ where, orderBy: [{ code: "asc" }, { id: "asc" }], skip, take, select: fgSelect }),
  ]);
  const fgIds = fgs.map((fg) => fg.id);
  const recipeItems: Item[] = fgIds.length ? await prisma.fGRecipeItem.findMany({
    where: { fg_id: { in: fgIds }, rm: { deleted_at: null } },
    select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true, rm: { select: { slug: true, code: true, name: true, unit: { select: { name: true } } } } },
  }) : [];
  const itemsByFg = new Map<string, Item[]>();
  recipeItems.forEach((item) => itemsByFg.set(item.fg_id, [...(itemsByFg.get(item.fg_id) ?? []), item]));
  const now = new Date();
  const period = { start_month: query.start_month ?? now.getUTCMonth() + 1, start_year: query.start_year ?? now.getUTCFullYear(), horizon: query.horizon };
  const projection = await loadBomProjection(prisma, fgIds, period);
  const months = Array.from({ length: query.horizon }, (_, index) => {
    const date = new Date(Date.UTC(period.start_year, period.start_month - 1 + index, 1));
    return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
  });
  const pageForecasts = fgIds.length ? await prisma.forecast.findMany({ where: { fg_id: { in: fgIds }, OR: months.map((month) => ({ month: month.month, year: month.year })) }, select: { fg_id: true, month: true, year: true } }) : [];
  const presentForecasts = new Set(pageForecasts.map((row) => `${row.fg_id}:${row.year}:${row.month}`));
  const rmIds = [...new Set(recipeItems.map((item) => item.rm_id))];
  const contributorRows: Array<{ fg_id: string; rm_id: string; quantity: Prisma.Decimal; use_size_calc: boolean; recipe: { fg: ContributorFg } }> = [];
  for (const batch of splitEvery(rmIds, 200)) contributorRows.push(...await prisma.fGRecipeItem.findMany({
    where: { rm_id: { in: batch }, rm: { deleted_at: null }, recipe: { fg: { deleted_at: null, status: { in: [...BOM_ELIGIBLE_FG_STATUSES] } } } },
    select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true, recipe: { select: { fg: { select: { id: true, code: true, name: true, size: { select: { size: true } } } } } } },
  }));
  const contributorsByRm = new Map<string, Map<string, { fg: ContributorFg; lines: BomLine[] }>>();
  for (const row of contributorRows) {
    const group = contributorsByRm.get(row.rm_id) ?? new Map();
    const fg = row.recipe.fg;
    const current = group.get(row.fg_id) ?? { fg: { id: fg.id, code: fg.code, name: fg.name, size: fg.size }, lines: [] };
    current.lines.push({ quantity: row.quantity.toString(), use_size_calc: row.use_size_calc });
    group.set(row.fg_id, current);
    contributorsByRm.set(row.rm_id, group);
  }
  const allContributorIds = [...new Set(contributorRows.map((row) => row.fg_id))];
  const forecastKeys = new Set<string>();
  for (const batch of splitEvery(allContributorIds, 500)) {
    const found = await prisma.forecast.findMany({ where: { fg_id: { in: batch }, OR: months.map((month) => ({ month: month.month, year: month.year })) }, select: { fg_id: true, month: true, year: true } });
    found.forEach((row) => forecastKeys.add(`${row.fg_id}:${row.year}:${row.month}`));
  }
  const shared = new Map<string, { months: number[]; incomplete: boolean }>();
  for (const ids of splitEvery(allContributorIds, 100)) {
    const forecast = await loadBomProjection(prisma, ids, period);
    for (const rmId of rmIds) {
      const fgsForRm = contributorsByRm.get(rmId);
      if (!fgsForRm) continue;
      for (const fgId of ids) {
        const contributor = fgsForRm.get(fgId);
        const entry = forecast.get(fgId);
        if (!contributor || !entry) continue;
        const allocation = convertFgAllocation(contributor.lines, entry.projection, contributor.fg.size?.size ?? null);
        const sum = shared.get(rmId) ?? { months: Array.from({ length: query.horizon }, () => 0), incomplete: false };
        allocation.monthly.forEach((amount, index) => {
          const missing = !forecastKeys.has(`${fgId}:${months[index]?.year}:${months[index]?.month}`) || !amount.complete;
          if (missing) sum.incomplete = true;
          sum.months[index] = (sum.months[index] ?? 0) + bomDecimalToNumber(amount.known);
        });
        shared.set(rmId, sum);
      }
    }
  }
  const rmSlugs = [...new Set(recipeItems.map((item) => item.rm.slug))];
  const rmContext = new Map((await readRmContext(rmSlugs, query)).map((row) => [row.rm_slug, row]));
  const rows: ResponseFgRecommendationRowDTO[] = [];
  for (const fg of fgs) {
    const recipe = itemsByFg.get(fg.id) ?? [];
    if (recipe.length === 0) {
      rows.push({ row_id: makeRowId(fg.id), fg_slug: fg.slug, fg_code: fg.code, fg_name: fg.name, rm_slug: null, rm_code: null, rm_name: null, rm_unit: null, placeholder: true, monthly: [], fg_need: null, fg_forecast_missing: true, shared_bom_total: null, shared_total_incomplete: true, other_fgs: [], net_stock: null, physical_stock: null, open_po: null, recommendation: null, work_order_status: null, work_order_id: null, work_order_version: null, work_order_quantity: null, correction: null, purchase_category: null });
      continue;
    }
    const entry = projection.get(fg.id);
    const fgMonthlyMissing = months.map((month) => !presentForecasts.has(`${fg.id}:${month.year}:${month.month}`));
    const uniqueRmItems = [...new Map(recipe.map((item) => [item.rm_id, item])).values()];
    for (const item of uniqueRmItems) {
      const samePairLines = recipe.filter((line) => line.rm_id === item.rm_id).map((line) => ({ quantity: line.quantity.toString(), use_size_calc: line.use_size_calc }));
      const allocation = entry ? convertFgAllocation(samePairLines, entry.projection, fg.size?.size ?? null) : null;
      const monthly = months.map((month, index) => {
        const calculated = allocation?.monthly[index];
        const forecastMissing = (fgMonthlyMissing[index] ?? true) || !calculated?.complete;
        return { month: month.month, year: month.year, amount: forecastMissing ? null : calculated ? bomDecimalToNumber(calculated.known) : 0, forecast_missing: forecastMissing };
      });
      const total = shared.get(item.rm_id) ?? { months: [], incomplete: true };
      const otherFgs = [...(contributorsByRm.get(item.rm_id)?.values() ?? [])].filter((other) => other.fg.id !== fg.id).map((other) => ({ code: other.fg.code, name: other.fg.name })).slice(0, 100);
      const context = rmContext.get(item.rm.slug);
      const pairedStock = context?.paired_fg_stock;
      rows.push({ row_id: makeRowId(fg.id, item.rm_id), fg_slug: fg.slug, fg_code: fg.code, fg_name: fg.name, rm_slug: item.rm.slug, rm_code: item.rm.code, rm_name: item.rm.name, rm_unit: item.rm.unit?.name ?? null, placeholder: false, monthly, fg_need: monthly.some((month) => month.amount === null) ? null : monthly.reduce((sum, month) => sum + (month.amount ?? 0), 0), fg_forecast_missing: monthly.some((month) => month.forecast_missing), shared_bom_total: total.months.reduce((sum, amount) => sum + amount, 0), shared_total_incomplete: total.incomplete, other_fgs: otherFgs, net_stock: context?.net_stock ?? null, physical_stock: context ? pairedStock ? pairedStock.rm_stock : context.current_stock : null, open_po: context?.open_po_quantity ?? null, recommendation: context?.recommendation_quantity ?? null, work_order_status: context?.work_order_status ?? null, work_order_id: context?.work_order_id ?? null, work_order_version: context?.work_order_version ?? null, work_order_quantity: context?.work_order_quantity ?? null, correction: context?.recommendation_correction ?? null, purchase_category: context?.planning?.purchase_category ?? null });
    }
  }
  rows.sort((a, b) => (a.fg_code ?? "").localeCompare(b.fg_code ?? "") || (a.rm_code ?? "").localeCompare(b.rm_code ?? ""));
  return { items: rows, total, page: query.page ?? 1, take, query };
};

export const reportRows = async (request: RequestFgRecommendationReportDTO): Promise<ResponseFgRecommendationReportDTO> => {
  const query = request.query ?? {};
  const listQuery = QueryFgRecommendationSchema.parse({ ...query, page: 1, take: 20 });
  const searchMatches = query.search ? await prisma.fGRecipeItem.groupBy({
    by: ["fg_id"],
    where: { rm: { deleted_at: null, OR: [{ code: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] } },
  }).then((items) => items.map((item) => item.fg_id)) : [];
  const where: Prisma.FinishGoodWhereInput = {
    deleted_at: null,
    status: { in: [...BOM_ELIGIBLE_FG_STATUSES] },
    ...(query.search ? { OR: [{ code: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }, { id: { in: searchMatches } }] } : {}),
  };
  const selectedIds = request.scope === "SELECTED" ? [...new Set(request.selected_ids)] : [];
  const selectedSet = request.scope === "SELECTED" ? new Set(selectedIds) : null;
  const selectedFgIds = selectedSet ? [...new Set(selectedIds.map(fgIdFromRowId).filter((id): id is string => id !== null))] : undefined;
  const selectedWhere = selectedFgIds ? { ...where, id: { in: selectedFgIds } } : where;
  const eligibleFgCount = await prisma.finishGood.count({ where: selectedWhere });
  assertReportSize(eligibleFgCount);
  if (!selectedFgIds) {
    const eligibleFgs = await prisma.finishGood.findMany({ where, select: { id: true } });
    const pairs = eligibleFgs.length ? await prisma.fGRecipeItem.groupBy({
      by: ["fg_id", "rm_id"],
      where: { fg_id: { in: eligibleFgs.map((fg) => fg.id) }, rm: { deleted_at: null } },
    }) : [];
    const fgsWithRecipe = new Set(pairs.map((pair) => pair.fg_id));
    assertReportSize(pairs.length + eligibleFgs.length - fgsWithRecipe.size);
  }
  if (selectedFgIds) {
    const fgs = await prisma.finishGood.findMany({ where: selectedWhere, select: fgSelect });
    const fgIds = fgs.map((fg) => fg.id);
    const recipes = fgIds.length ? await prisma.fGRecipeItem.groupBy({ by: ["fg_id", "rm_id"], where: { fg_id: { in: fgIds }, rm: { deleted_at: null } } }) : [];
    const recipePairs = new Set(recipes.map((item) => makeRowId(item.fg_id, item.rm_id)));
    const fgsWithRecipe = new Set(recipes.map((item) => item.fg_id));
    const validIds = new Set(fgs.filter((fg) => !fgsWithRecipe.has(fg.id)).map((fg) => makeRowId(fg.id)));
    recipePairs.forEach((id) => validIds.add(id));
    assertSelectedMembership(selectedIds, [...validIds]);
  }
  const result = await list({ ...listQuery, take: 50_000 }, selectedFgIds);
  const output = selectedSet ? result.items.filter((row) => selectedSet.has(row.row_id)) : result.items;
  assertReportSize(output.length);
  return buildReport(output, request);
};

const buildReport = (rows: ResponseFgRecommendationRowDTO[], request: RequestFgRecommendationReportDTO): ResponseFgRecommendationReportDTO => {
  const labels: Record<string, string> = { fg_code: "Kode FG", fg_name: "Nama FG", rm_code: "Kode RM", rm_name: "Nama RM", need_months: "Kebutuhan per bulan", fg_need: "Kebutuhan FG", shared_bom_total: "Total BOM RM", other_fgs: "FG lain", net_stock: "Net Stock RM", physical_stock: "Stok fisik RM", open_po: "Open PO RM", recommendation: "Rekomendasi RM", work_order_status: "Status WO" };
  const keys = request.columns ?? ["fg_code", "fg_name", "rm_code", "rm_name", "need_months", "fg_need", "shared_bom_total", "other_fgs", "net_stock", "physical_stock", "open_po", "recommendation", "work_order_status"];
  const reportRows = rows.map((row) => Object.fromEntries(keys.map((key) => [key, key === "need_months" ? row.monthly.map((month) => `${month.year}-${month.month}: ${month.amount === null ? "forecast belum tersedia" : month.amount}`).join("; ") : key === "other_fgs" ? row.other_fgs.map((fg) => fg.code ?? fg.name).join(", ") : row[key as keyof ResponseFgRecommendationRowDTO] ?? null])));
  return ResponseFgRecommendationReportSchema.parse({ title: "Rekomendasi FG", columns: keys.map((key) => ({ key, label: labels[key] ?? key })), rows: reportRows, total: reportRows.length });
};

export const reportCsv = async (request: RequestFgRecommendationReportDTO): Promise<Buffer> => {
  const report = await reportRows(request);
  const escape = (value: unknown) => { const raw = value === null || value === undefined ? "" : String(value); const safe = typeof value === "string" && /^[=+@-]/.test(raw) ? `'${raw}` : raw; return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
  return Buffer.from(`\uFEFF${[report.columns.map((column) => escape(column.label)).join(","), ...report.rows.map((row) => report.columns.map((column) => escape(row[column.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
