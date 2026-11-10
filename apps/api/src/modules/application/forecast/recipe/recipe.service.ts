import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { NotFoundError, BadRequestError } from "../../../../lib/errors.js";
import { isPrismaNotFoundError, isPrismaForeignKeyError } from "../../../../lib/prisma-errors.js";
import { Prisma } from "@prisma/client";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { RequestFGRecipeDTO, ResponseFGRecipeDTO, QueryFGRecipeDTO, ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeBOMDTO, ResponseFGRecipeBOMDTO } from "./recipe.schema.js";
import { FG_RECIPE_INCLUDE, mapRecipeResponse, recipeOrderSql, recipeWhereSql } from "./recipe-read.shared.js";
import type { FGWithRecipe } from "./recipe-read.shared.js";
import { loadBomProjection, type BomFgProjectionEntry } from "./recipe-bom.shared.js";
import { addBomAmounts, convertBomAmount, type BomAmount } from "../../../../lib/planning/recipe-bom.utils.js";
import { assertNotOpenProdevMember } from "../internal/prodev-member.shared.js";
import { assertForecastPeriodRange, shiftMonth } from "../internal/forecast.period.utils.js";

const DEFAULT_BOM_HORIZON = 4;
const HISTORY_MONTHS = 4;
const MISSING_BOM_AMOUNT: BomAmount = { available: false, value: null };

const buildBomCalculation = (
    fg: FGWithRecipe,
    entry: BomFgProjectionEntry | undefined,
    period: QueryFGRecipeBOMDTO,
): ResponseFGRecipeBOMDTO => {
    const items = fg.recipe?.items ?? [];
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
            safety_stock_outlet: MISSING_BOM_AMOUNT,
            total_safety_stock: MISSING_BOM_AMOUNT,
            ingredients: items.map((item, index) => ({
                line_index: index,
                rm_slug: item.rm.slug,
                valid: item.rm.deleted_at === null,
                monthly: forecastPeriods.map((month) => ({ ...month, amount: MISSING_BOM_AMOUNT })),
                safety_stock: MISSING_BOM_AMOUNT,
                safety_stock_outlet: MISSING_BOM_AMOUNT,
                total_safety_stock: MISSING_BOM_AMOUNT,
            })),
        };
    }

    const { projection, size } = entry;
    // Deprecated wire fields: Safety Stock Toko is inside Forecast M1, so this line is 0 and the total equals safety_stock.
    const outletSafety = projection.safety_stock_outlet ?? { available: true, value: 0 };
    return {
        period,
        eligible: true,
        history: projection.history,
        forecast: projection.forecast,
        safety_stock: projection.safety_stock,
        safety_stock_outlet: outletSafety,
        total_safety_stock: addBomAmounts(projection.safety_stock, outletSafety),
        safety_source: entry.safety.source,
        safety_window_months: entry.safety.windowMonths,
        ingredients: items.map((item, index) => {
            const valid = item.rm.deleted_at === null;
            const quantity = item.quantity.toString();
            const baseSafety = valid ? convertBomAmount(projection.safety_stock, quantity, item.use_size_calc, size) : MISSING_BOM_AMOUNT;
            const outlet = valid ? convertBomAmount(outletSafety, quantity, item.use_size_calc, size) : MISSING_BOM_AMOUNT;
            return {
                line_index: index,
                rm_slug: item.rm.slug,
                valid,
                monthly: projection.forecast.map((month) => ({
                    ...month,
                    amount: valid ? convertBomAmount(month.amount, quantity, item.use_size_calc, size) : MISSING_BOM_AMOUNT,
                })),
                safety_stock: baseSafety,
                safety_stock_outlet: outlet,
                total_safety_stock: addBomAmounts(baseSafety, outlet),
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
            FROM "finish_goods" fg
            LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id
            ${whereSql}
        `);
        const total = Number(countRows[0]?.total ?? 0);
        const page = Number(query.page ?? 1);
        if (total === 0) return { items: [], total: 0, page, take, query };

        const idRows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
            SELECT fg.id
            FROM "finish_goods" fg
            LEFT JOIN "fg_recipes" fr ON fr.fg_id = fg.id
            ${whereSql}
            ORDER BY ${orderSql}
            LIMIT ${take} OFFSET ${skip}
        `);
        const orderedIds = idRows.map((r) => r.id);

        const rows = await tx.finishGood.findMany({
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
    const fg = await prisma.finishGood.findFirst({
        where: { slug: fgSlug, deleted_at: null, status: { notIn: ["DISCONTINUE", "NEW_LAUNCHING"] } },
        include: FG_RECIPE_INCLUDE,
    });
    if (!fg) throw new NotFoundError("FG tidak ditemukan");
    return mapRecipeResponse(fg);
};

export const upsertWithOutcome = async (
    fgSlug: string,
    data: RequestFGRecipeDTO,
    actorEmail: string,
): Promise<{ recipe: ResponseFGRecipeDTO; activity: "CREATE" | "UPDATE" }> => {
    try {
        return await prisma.$transaction(async (tx) => {
            // Parent and material locks serialize recipe edits and block concurrent soft deletion.
            const [fg] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
                SELECT id FROM "finish_goods"
                WHERE slug = ${fgSlug} AND deleted_at IS NULL
                FOR UPDATE
            `);
            if (!fg) throw new NotFoundError("FG tidak ditemukan");
            await assertNotOpenProdevMember(tx, fg.id);

            const previousCount = await tx.fGRecipeItem.count({ where: { fg_id: fg.id } });
            const rmSlugs = data.items.map((item) => item.rm_slug);
            const rms = await tx.$queryRaw<Array<{ id: string; slug: string }>>(Prisma.sql`
                SELECT id, slug FROM "raw_materials"
                WHERE slug IN (${Prisma.join(rmSlugs)}) AND is_others = false AND deleted_at IS NULL
                ORDER BY id FOR SHARE
            `);
            if (rms.length !== new Set(rmSlugs).size) {
                throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
            }
            const rmIdBySlug = new Map(rms.map((rm) => [rm.slug, rm.id]));
            await tx.fGRecipe.upsert({
                where: { fg_id: fg.id },
                create: { fg_id: fg.id, description: data.description ?? null, updated_by: actorEmail },
                update: { description: data.description ?? null, updated_by: actorEmail },
            });
            await tx.fGRecipeItem.deleteMany({ where: { fg_id: fg.id } });
            await tx.fGRecipeItem.createMany({
                data: data.items.map((item) => {
                    const rmId = rmIdBySlug.get(item.rm_slug);
                    if (!rmId) throw new BadRequestError("Bahan baku tidak valid");
                    return {
                        fg_id: fg.id,
                        rm_id: rmId,
                        quantity: item.quantity,
                        use_size_calc: item.use_size_calc ?? false,
                    };
                }),
            });
            const saved = await tx.finishGood.findUnique({ where: { id: fg.id }, include: FG_RECIPE_INCLUDE });
            if (!saved) throw new NotFoundError("FG tidak ditemukan");
            return { recipe: mapRecipeResponse(saved), activity: previousCount === 0 ? "CREATE" : "UPDATE" };
        });
    } catch (err) {
        if (isPrismaForeignKeyError(err)) {
            throw new BadRequestError("Satu atau lebih bahan baku tidak ditemukan atau tidak valid");
        }
        throw err;
    }
};

export const upsert = async (fgSlug: string, data: RequestFGRecipeDTO, actorEmail: string): Promise<ResponseFGRecipeDTO> =>
    (await upsertWithOutcome(fgSlug, data, actorEmail)).recipe;

export const destroy = async (fgSlug: string): Promise<{ message: string }> => {
    try {
        await prisma.$transaction(async (tx) => {
            const [fg] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
                SELECT id FROM "finish_goods"
                WHERE slug = ${fgSlug} AND deleted_at IS NULL
                FOR UPDATE
            `);
            if (!fg) throw new NotFoundError("FG tidak ditemukan");
            await assertNotOpenProdevMember(tx, fg.id);
            await tx.fGRecipe.delete({ where: { fg_id: fg.id } });
        });
    } catch (err) {
        if (isPrismaNotFoundError(err)) throw new NotFoundError("Resep belum ada utk FG ini");
        throw err;
    }
    return { message: "Resep berhasil dihapus" };
};

export const materialOptions = async (
    query: QueryFGRecipeDTO,
): Promise<PaginatedResponse<ResponseFGRecipeMaterialOptionDTO, QueryFGRecipeDTO>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 50));
    const where: Prisma.RawMaterialWhereInput = {
        deleted_at: null,
        is_others: false,
        ...(query.search ? { OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { barcode: { contains: query.search, mode: "insensitive" } },
        ] } : {}),
    };
    const [items, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where, skip, take, orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true, barcode: true },
        }),
        prisma.rawMaterial.count({ where }),
    ]);
    return { items, total, page, take, query };
};

export const reportRows = async (request: import("@erp/shared/forecast/recipe/recipe.schema").RequestFGRecipeTableReportDTO): Promise<import("@erp/shared/forecast/recipe/recipe.schema").ResponseFGRecipeTableReportDTO> => {
    const { ResponseFGRecipeTableReportSchema } = await import("@erp/shared/forecast/recipe/recipe.schema");
    const { ConflictError } = await import("../../../../lib/errors.js");
    const query = request.query ?? {};
    const keys = request.columns ?? ["fg_code", "fg_name", "fg_unit", "description", "item_count", "updated_at"];
    const expanded = keys.some(key => ["rm_barcode", "rm_name", "rm_unit", "quantity", "use_size_calc"].includes(key));
    return prisma.$transaction(async tx => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const predicate = Prisma.sql`${recipeWhereSql(query)} ${request.scope === "SELECTED" ? Prisma.sql`AND fg.slug = ANY(${request.selected_ids}::text[])` : Prisma.empty}`;
        const counts = await tx.$queryRaw<Array<{ count: number; emitted: number }>>`SELECT COUNT(*)::int AS count, COALESCE(SUM(${expanded}::boolean::integer * GREATEST(1, (SELECT COUNT(*) FROM fg_recipe_items item WHERE item.fg_id = fg.id)) + (1-${expanded}::boolean::integer)),0)::int AS emitted FROM finish_goods fg LEFT JOIN fg_recipes fr ON fr.fg_id = fg.id ${predicate}`;
        const count = counts[0]?.count ?? 0;
        if (request.scope === "SELECTED" && count !== request.selected_ids.length) throw new ConflictError("Pilihan data berubah. Refresh dan pilih ulang.");
        if ((counts[0]?.emitted ?? 0) > 50_000) throw new BadRequestError("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        const ids = await tx.$queryRaw<Array<{ id: string }>>`SELECT fg.id FROM finish_goods fg LEFT JOIN fg_recipes fr ON fr.fg_id=fg.id ${predicate} ORDER BY ${recipeOrderSql(query)}`;
        const records: FGWithRecipe[] = [];
        for (let index = 0; index < ids.length; index += 1000) records.push(...await tx.finishGood.findMany({ where: { id: { in: ids.slice(index,index+1000).map(r => r.id) } }, include: FG_RECIPE_INCLUDE }));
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
            // Deprecated columns: Safety Stock Toko is inside Forecast M1, so the outlet line is 0.
            const outlet = calculated ? calculated.safety_stock_outlet ?? { available: true as const, value: 0 } : undefined;
            const total = calculated && outlet ? addBomAmounts(calculated.safety_stock, outlet) : undefined;
            const items = expanded && row.items.length ? row.items : [undefined];
            return items.map(item => Object.fromEntries(keys.map(key => [key, key === "bom-safety-stock" ? calculated?.safety_stock.value ?? null : key === "bom-safety-stock-outlet" ? outlet?.value ?? null : key === "bom-total-safety-stock" ? total?.value ?? null : key === "updated_at" ? new Date(row.updated_at).toISOString() : key === "rm_barcode" ? item?.rm_barcode ?? null : key === "rm_name" ? item?.rm_name ?? null : key === "rm_unit" ? item?.rm_unit ?? null : key === "quantity" ? item?.quantity ?? null : key === "use_size_calc" ? item?.use_size_calc ?? null : row[key]])));
        });
        return ResponseFGRecipeTableReportSchema.parse({ title: "FG Recipes", columns: keys.map(key => ({ key, label: key === "bom-safety-stock" ? "Safety Stock" : key === "bom-safety-stock-outlet" ? "Safety Stock Outlet" : key === "bom-total-safety-stock" ? "Total Safety Stock" : key.replaceAll("_", " ") })), rows, total: rows.length });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 120_000 });
};
export const reportCsv = async (request: import("@erp/shared/forecast/recipe/recipe.schema").RequestFGRecipeTableReportDTO): Promise<Buffer> => {
    const { FG_RECIPE_IMPORT_HEADERS, encodeRecipeCsvText } = await import("@erp/shared/forecast/recipe/import/import.schema");
    const canonicalColumns = ["fg_code", "fg_name", "fg_unit", "description", "rm_barcode", "rm_name", "rm_unit", "quantity", "use_size_calc"] as const;
    const columns = request.columns ?? (request.query?.recipe_state === "without_recipe" ? canonicalColumns.slice(0, 3) : [...canonicalColumns]);
    const data = await reportRows({ ...request, columns });
    if (!request.columns) data.columns = data.columns.map(column => {
        const key = canonicalColumns.find(key => key === column.key);
        return { ...column, label: key ? FG_RECIPE_IMPORT_HEADERS[key] : column.label };
    });
    const escape = (value: import("@erp/shared/report/report.schema").ReportCellDTO) => { const raw = value === null ? "" : typeof value === "boolean" ? value ? "TRUE" : "FALSE" : String(value); const text = typeof value === "string" ? encodeRecipeCsvText(raw) : raw; return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; };
    return Buffer.from(`\uFEFF${[data.columns.map(c => escape(c.label)).join(","), ...data.rows.map(row => data.columns.map(c => escape(row[c.key] ?? null)).join(","))].join("\r\n")}\r\n`, "utf8");
};
