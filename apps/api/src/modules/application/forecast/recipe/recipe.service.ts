import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { BadRequestError, ConflictError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../../lib/prisma-errors.js";
import { lockItems } from "../../../../lib/item-lock.js";
import { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { RequestFGRecipeDTO, ResponseFGRecipeDTO, QueryFGRecipeDTO, ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeBOMDTO, ResponseFGRecipeBOMDTO } from "./recipe.schema.js";
import { FG_RECIPE_IMPORT_HEADERS, encodeRecipeCsvText } from "@erp/shared/forecast/recipe/import/import.schema";
import { ResponseFGRecipeTableReportSchema, type RequestFGRecipeTableReportDTO, type ResponseFGRecipeTableReportDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import type { ReportCellDTO } from "@erp/shared/report/report.schema";
import { FG_RECIPE_INCLUDE, RECIPE_FROM_SQL, isValidRecipeComponent, mapRecipeResponse, recipeOrderSql, recipeWhereSql } from "./recipe-read.shared.js";
import type { FGWithRecipe } from "./recipe-read.shared.js";
import { loadBomProjection, type BomFgProjectionEntry } from "./recipe-bom.shared.js";
import { convertBomAmount, type BomAmount } from "../../../../lib/planning/recipe-bom.utils.js";
import { assertNotOpenProdevMember } from "../internal/prodev-member.shared.js";
import { assertForecastPeriodRange, shiftMonth } from "../internal/forecast.period.utils.js";
import { itemNotFound } from "../../inventory/shared/item-access.shared.js";
import { resolveItemId, resolveItemIds } from "../../inventory/shared/item-resolve.shared.js";

const DEFAULT_BOM_HORIZON = 4;
const HISTORY_MONTHS = 4;
const MISSING_BOM_AMOUNT: BomAmount = { available: false, value: null };
const INVALID_COMPONENT_MESSAGE = "Satu atau lebih bahan baku tidak ditemukan atau tidak valid";

const buildBomCalculation = (
    fg: FGWithRecipe,
    entry: BomFgProjectionEntry | undefined,
    period: QueryFGRecipeBOMDTO,
): ResponseFGRecipeBOMDTO => {
    const items = fg.fg_detail?.recipe?.items ?? [];
    const historyPeriods = Array.from({ length: HISTORY_MONTHS }, (_, index) =>
        shiftMonth(period.start_year, period.start_month, index - HISTORY_MONTHS));
    const forecastPeriods = Array.from({ length: period.horizon }, (_, index) =>
        shiftMonth(period.start_year, period.start_month, index));

    if (!entry) {
        return {
            period,
            eligible: false,
            history: historyPeriods.map((month) => ({ ...month, amount: MISSING_BOM_AMOUNT })),
            forecast: forecastPeriods.map((month) => ({ ...month, amount: MISSING_BOM_AMOUNT })),
            safety_stock: MISSING_BOM_AMOUNT,
            ingredients: items.map((item, index) => ({
                line_index: index,
                rm_slug: item.rm.item.slug,
                valid: isValidRecipeComponent(item.rm),
                monthly: forecastPeriods.map((month) => ({ ...month, amount: MISSING_BOM_AMOUNT })),
                safety_stock: MISSING_BOM_AMOUNT,
            })),
        };
    }

    const { projection, size } = entry;
    return {
        period,
        eligible: true,
        history: projection.history,
        forecast: projection.forecast,
        safety_stock: projection.safety_stock,
        safety_source: entry.safety.source,
        safety_window_months: entry.safety.windowMonths,
        ingredients: items.map((item, index) => {
            const valid = isValidRecipeComponent(item.rm);
            const quantity = item.quantity.toString();
            return {
                line_index: index,
                rm_slug: item.rm.item.slug,
                valid,
                monthly: projection.forecast.map((month) => ({
                    ...month,
                    amount: valid ? convertBomAmount(month.amount, quantity, item.use_size_calc, size) : MISSING_BOM_AMOUNT,
                })),
                safety_stock: valid ? convertBomAmount(projection.safety_stock, quantity, item.use_size_calc, size) : MISSING_BOM_AMOUNT,
            };
        }),
    };
};

export const list = async (
    query: QueryFGRecipeDTO,
): Promise<PaginatedResponse<ResponseFGRecipeDTO, QueryFGRecipeDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));

    const whereSql = recipeWhereSql(query);

    // COALESCE(fr.updated_at, fg.updated_at) so FG without a recipe yet sort as
    // "last touched = FG's own updated_at" instead of SQL NULL — Postgres's default
    // NULLS FIRST on DESC would otherwise push every recipe-less FG ahead of FG with
    // an actually-recent recipe edit, inverting the "recently updated first" intent.
    // Prisma's relation `orderBy` can't express NULLS placement on a to-one relation,
    // hence raw SQL for the ordering pass only (detail/upsert/destroy stay pure Prisma).
    const orderSql = recipeOrderSql(query);

    // Resolve the BOM anchor once through the request boundary; a single resolved
    // period drives the list calculation so the browser and server cannot disagree.
    const now = new Date();
    const period: QueryFGRecipeBOMDTO = {
        start_month: query.start_month !== undefined ? Number(query.start_month) : now.getUTCMonth() + 1,
        start_year: query.start_year !== undefined ? Number(query.start_year) : now.getUTCFullYear(),
        horizon: query.horizon !== undefined ? Math.max(4, Number(query.horizon)) : DEFAULT_BOM_HORIZON,
    };
    assertForecastPeriodRange(period.start_year, period.start_month, period.horizon);
    const shouldCalculate = query.recipe_state !== "without_recipe";

    // Count/page/ingredients/projection reads form one coherent response, so they
    // share a repeatable-read transaction. `without_recipe` skips the projection
    // entirely and performs no Forecast/Safety/stock/issuance reads.
    return prisma.$transaction(async (tx) => {
        const countRows = await tx.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
            SELECT COUNT(*)::bigint AS total
            ${RECIPE_FROM_SQL}
            ${whereSql}
        `);
        const total = Number(countRows[0]?.total ?? 0);
        const page = Number(query.page ?? 1);
        if (total === 0) return { items: [], total: 0, page, take, query };

        const idRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT fg.id
            ${RECIPE_FROM_SQL}
            ${whereSql}
            ORDER BY ${orderSql}
            LIMIT ${take} OFFSET ${skip}
        `);
        const orderedIds = idRows.map((r) => r.id);

        const rows = await tx.item.findMany({
            where: { id: { in: orderedIds } },
            include: FG_RECIPE_INCLUDE,
        });
        const byId = new Map(rows.map((r) => [r.id, r]));
        const ordered = orderedIds
            .map((id) => byId.get(id))
            .filter((row): row is FGWithRecipe => row != null);

        if (!shouldCalculate) {
            return { items: ordered.map(mapRecipeResponse), total, page, take, query };
        }

        const projection = await loadBomProjection(tx, orderedIds, period);
        return {
            items: ordered.map((fg) => ({
                ...mapRecipeResponse(fg),
                calculation: buildBomCalculation(fg, projection.get(fg.id), period),
            })),
            total,
            page,
            take,
            query,
        };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
};

export const detail = async (fgSlug: string): Promise<ResponseFGRecipeDTO> => {
    // Canonical slug first, then the legacy FG slug (IM21).
    const fgId = await resolveItemId(prisma, fgSlug, "FG");
    const fg = fgId === null ? null : await prisma.item.findFirst({
        where: {
            id: fgId,
            deleted_at: null,
            status: { notIn: ["DISCONTINUE", "NEW_LAUNCHING"] },
            fg_detail: { is: { removed_at: null } },
        },
        include: FG_RECIPE_INCLUDE,
    });
    if (!fg) throw itemNotFound("FG tidak ditemukan");
    return mapRecipeResponse(fg);
};

export const upsertWithOutcome = async (
    fgSlug: string,
    data: RequestFGRecipeDTO,
    actorEmail: string,
): Promise<{ recipe: ResponseFGRecipeDTO; activity: "CREATE" | "UPDATE" }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // Ids from the slugs first (no lock); the item lock below re-checks every one of them (L045).
            const fgId = await resolveItemId(tx, fgSlug, "FG");
            if (fgId === null) throw itemNotFound("FG tidak ditemukan");
            const rmSlugs = [...new Set(data.items.map((item) => item.rm_slug))];
            const rmIdBySlug = await resolveItemIds(tx, rmSlugs, "RM");
            if (rmIdBySlug.size !== rmSlugs.length) throw new BadRequestError(INVALID_COMPONENT_MESSAGE);
            // IM14: a recipe item is never the recipe's own FG item.
            if ([...rmIdBySlug.values()].includes(fgId)) {
                throw new BadRequestError("Bahan baku tidak boleh sama dengan FG sendiri.");
            }

            // D14, IM4 (flow.md#locks step 3): the FG and every component, ids ascending, one statement; then the roles.
            const locked = await lockItems(tx, [fgId, ...rmIdBySlug.values()]);
            const fg = locked.get(fgId);
            if (!fg || fg.deleted_at !== null || !fg.fg_role) throw itemNotFound("FG tidak ditemukan");
            await assertNotOpenProdevMember(tx, fgId);
            for (const rmId of rmIdBySlug.values()) {
                const rm = locked.get(rmId);
                if (!rm || rm.deleted_at !== null || !rm.rm_role || rm.is_others) throw new BadRequestError(INVALID_COMPONENT_MESSAGE);
            }

            const previousCount = await tx.fGRecipeItem.count({ where: { fg_id: fgId } });
            await tx.fGRecipe.upsert({
                where: { fg_id: fgId },
                create: { fg_id: fgId, description: data.description ?? null, updated_by: actorEmail },
                update: { description: data.description ?? null, updated_by: actorEmail },
            });
            await tx.fGRecipeItem.deleteMany({ where: { fg_id: fgId } });
            await tx.fGRecipeItem.createMany({
                data: data.items.map((item) => {
                    const rmId = rmIdBySlug.get(item.rm_slug);
                    if (!rmId) throw new BadRequestError("Bahan baku tidak valid");
                    return {
                        fg_id: fgId,
                        rm_id: rmId,
                        quantity: item.quantity,
                        use_size_calc: item.use_size_calc ?? false,
                    };
                }),
            });
            const saved = await tx.item.findUnique({ where: { id: fgId }, include: FG_RECIPE_INCLUDE });
            if (!saved) throw itemNotFound("FG tidak ditemukan");
            return { recipe: mapRecipeResponse(saved), activity: previousCount === 0 ? "CREATE" : "UPDATE" };
        });
    } catch (err) {
        if (isPrismaForeignKeyError(err)) throw new BadRequestError(INVALID_COMPONENT_MESSAGE);
        throw err;
    }
};

export const upsert = async (fgSlug: string, data: RequestFGRecipeDTO, actorEmail: string): Promise<ResponseFGRecipeDTO> =>
    (await upsertWithOutcome(fgSlug, data, actorEmail)).recipe;

export const destroy = async (fgSlug: string): Promise<{ message: string }> => {
    try {
        await prisma.$transaction(async (tx) => {
            const fgId = await resolveItemId(tx, fgSlug, "FG");
            if (fgId === null) throw itemNotFound("FG tidak ditemukan");
            const fg = (await lockItems(tx, [fgId])).get(fgId);
            if (!fg || fg.deleted_at !== null || !fg.fg_role) throw itemNotFound("FG tidak ditemukan");
            await assertNotOpenProdevMember(tx, fgId);
            await tx.fGRecipe.delete({ where: { fg_id: fgId } });
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw itemNotFound("Resep belum ada utk FG ini");
        throw err;
    }
    return { message: "Resep berhasil dihapus" };
};

export const materialOptions = async (
    query: QueryFGRecipeDTO,
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 50));
    const where: Prisma.ItemWhereInput = {
        deleted_at: null,
        is_others: false,
        rm_detail: { is: { removed_at: null } },
        ...(query.search ? { OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { sku: { contains: query.search, mode: "insensitive" } },
        ] } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.item.findMany({
            where, skip, take, orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true, sku: true },
        }),
        prisma.item.count({ where }),
    ]);
    // The wire field keeps its name `barcode`; its value is the item SKU (IM1b).
    return { items: rows.map((row) => ({ slug: row.slug, name: row.name, barcode: row.sku })), total, page, take, query };
};

// IM1b: the identity columns say SKU in print and CSV; the other labels keep the key words.
const reportLabel = (key: string): string =>
    key === "bom-safety-stock" ? "Safety Stock"
    : key === "fg_code" ? FG_RECIPE_IMPORT_HEADERS.fg_code
    : key === "rm_barcode" ? FG_RECIPE_IMPORT_HEADERS.rm_barcode
    : key.replaceAll("_", " ");

export const reportRows = async (request: RequestFGRecipeTableReportDTO): Promise<ResponseFGRecipeTableReportDTO> => {
    const query = request.query ?? {};
    const keys = request.columns ?? ["fg_code", "fg_name", "fg_unit", "description", "item_count", "updated_at"];
    const expanded = keys.some(key => ["rm_barcode", "rm_name", "rm_unit", "quantity", "use_size_calc"].includes(key));
    return prisma.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const predicate = Prisma.sql`${recipeWhereSql(query)} ${request.scope === "SELECTED" ? Prisma.sql`AND fg.slug = ANY(${request.selected_ids}::text[])` : Prisma.empty}`;
        const counts = await tx.$queryRaw<Array<{ count: number; emitted: number }>>`SELECT COUNT(*)::int AS count, COALESCE(SUM(${expanded}::boolean::integer * GREATEST(1, (SELECT COUNT(*) FROM fg_recipe_items item WHERE item.fg_id = fg.id)) + (1-${expanded}::boolean::integer)),0)::int AS emitted ${RECIPE_FROM_SQL} ${predicate}`;
        const count = counts[0]?.count ?? 0;
        if (request.scope === "SELECTED" && count !== request.selected_ids.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if ((counts[0]?.emitted ?? 0) > 50_000) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        const ids = await tx.$queryRaw<Array<{ id: string }>>`SELECT fg.id ${RECIPE_FROM_SQL} ${predicate} ORDER BY ${recipeOrderSql(query)}`;
        const records: FGWithRecipe[] = [];
        for (let index = 0; index < ids.length; index += 1000) records.push(...await tx.item.findMany({ where: { id: { in: ids.slice(index,index+1000).map(r => r.id) } }, include: FG_RECIPE_INCLUDE }));
        const projection = keys.some(key => key.startsWith("bom-"))
            ? await loadBomProjection(tx, ids.map(row => row.id), {
                start_month: query.start_month ?? new Date().getUTCMonth() + 1,
                start_year: query.start_year ?? new Date().getUTCFullYear(),
                horizon: query.horizon ?? 4,
            }) : new Map<string, BomFgProjectionEntry>();
        const byId = new Map(records.map(row => [row.id, row]));
        const rows = ids.flatMap(({ id }) => {
            const fg = byId.get(id); if (!fg) return [];
            const row = mapRecipeResponse(fg);
            const calculated = projection.get(id)?.projection;
            const items = expanded && row.items.length ? row.items : [undefined];
            return items.map(item => Object.fromEntries(keys.map(key => [key, key === "bom-safety-stock" ? calculated?.safety_stock.value ?? null : key === "updated_at" ? new Date(row.updated_at).toISOString() : key === "rm_barcode" ? item?.rm_barcode ?? null : key === "rm_name" ? item?.rm_name ?? null : key === "rm_unit" ? item?.rm_unit ?? null : key === "quantity" ? item?.quantity ?? null : key === "use_size_calc" ? item?.use_size_calc ?? null : row[key]])));
        });
        return ResponseFGRecipeTableReportSchema.parse({ title: "FG Recipes", columns: keys.map(key => ({ key, label: reportLabel(key) })), rows, total: rows.length });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
};

export const reportCsv = async (request: RequestFGRecipeTableReportDTO): Promise<Buffer> => {
    const canonicalColumns = ["fg_code", "fg_name", "fg_unit", "description", "rm_barcode", "rm_name", "rm_unit", "quantity", "use_size_calc"] as const;
    const columns = request.columns ?? (request.query?.recipe_state === "without_recipe" ? canonicalColumns.slice(0, 3) : [...canonicalColumns]);
    const data = await reportRows({ ...request, columns });
    if (!request.columns) data.columns = data.columns.map(column => {
        const key = canonicalColumns.find(key => key === column.key);
        return { ...column, label: key ? FG_RECIPE_IMPORT_HEADERS[key] : column.label };
    });
    const escape = (value: ReportCellDTO) => { const raw = value === null ? "" : typeof value === "boolean" ? value ? "TRUE" : "FALSE" : String(value); const text = typeof value === "string" ? encodeRecipeCsvText(raw) : raw; return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
    return Buffer.from(`﻿${[data.columns.map(c => escape(c.label)).join(","), ...data.rows.map(row => data.columns.map(c => escape(row[c.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
