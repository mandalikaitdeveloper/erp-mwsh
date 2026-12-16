import { Prisma, type ItemType } from "@prisma/client";
import { formatRatio, quantityInItemUnit, type UnitOption } from "@erp/shared/lib/unit-ratio";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import {
    componentRefusals, conversionIdsOf, optionsOfComponent, readConversionTrees, unitOptionsByComponent, type LockedItem,
} from "../../../../lib/recipe-write.js";
import { escapeLike } from "../../../../lib/sql-like.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { abbreviationOf, suggestSku } from "../internal/prodev.code.utils.js";
import {
    REFERENCE_ITEM_WHERE, adoptableGroupsQuery, hasAdoptableMembers, loadSalesHistoryMonths,
} from "../internal/prodev.fg.shared.js";
import { currentPeriod, periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import { ROLE_CANDIDATE_SELECT, suggestRoles } from "../internal/prodev.role.utils.js";
import {
    MAX_PRODEV_BOM_ITEMS,
    type QueryProdevAdoptableGroupDTO,
    type QueryProdevComponentOptionDTO,
    type QueryProdevFgOptionDTO,
    type QueryProdevReferenceGroupDTO,
    type QueryProdevReferenceMemberDTO,
    type ResponseProdevAdoptableGroupListDTO,
    type ResponseProdevComponentOptionDTO,
    type ResponseProdevComponentOptionListDTO,
    type ResponseProdevFgOptionListDTO,
    type ResponseProdevFgOptionRowDTO,
    type ResponseProdevReferenceGroupListDTO,
    type ResponseProdevReferenceMemberListDTO,
    type ResponseProdevReferenceRecipeDTO,
} from "./options.schema.js";

// A reference group is a handful of FG items. The cap only bounds a bad data case (S22).
const MAX_REFERENCE_ROWS = 100;

// The reads of one request run in one REPEATABLE READ snapshot, as the production recipe reads (flow.md → Reads).
const READ_OPTIONS = {
    isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    maxWait: 10_000,
    timeout: 30_000,
};

const referenceGroupNotFound = () => new NotFoundError("Grup referensi tidak ditemukan");

const assertReferenceGroup = async (groupId: string): Promise<void> => {
    const group = await prisma.forecastGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!group) throw referenceGroupNotFound();
};

/**
 * A parameter row keys an item or an old FG (`fg_id`, item_id NULL). Prodev reads items only (BR1), so every list adds
 * the item filter; this helper narrows the nullable `item` relation for the type checker.
 */
const withItem = <T extends { item: object | null }>(rows: T[]): Array<T & { item: NonNullable<T["item"]> }> =>
    rows.flatMap((row) => (row.item === null ? [] : [{ ...row, item: row.item }]));

/** Lists groups that have at least one ACTIVE FG item member that is not in Trash (BR2). Two queries per page. */
export const listReferenceGroups = async (
    query: QueryProdevReferenceGroupDTO,
): Promise<ResponseProdevReferenceGroupListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.ForecastGroupWhereInput = {
        members: { some: { item: REFERENCE_ITEM_WHERE } },
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.forecastGroup.findMany({
            where, skip, take,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { id: true, name: true, _count: { select: { members: { where: { item: REFERENCE_ITEM_WHERE } } } } },
        }),
        prisma.forecastGroup.count({ where }),
    ]);
    return {
        items: rows.map((row) => ({ id: row.id, name: row.name, member_count: row._count.members })),
        total, page, take, query,
    };
};

type AdoptableGroupRow = { id: string; name: string; member_count: number; lowest_sku: string | null };

/** Lists the groups that a Projection can adopt (BR5), with the default SKU abbreviation. Two queries per page. */
export const listAdoptableGroups = async (
    query: QueryProdevAdoptableGroupDTO,
): Promise<ResponseProdevAdoptableGroupListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const groups = adoptableGroupsQuery(query.search);
    const [rows, counted] = await Promise.all([
        prisma.$queryRaw<AdoptableGroupRow[]>`${groups} ORDER BY g.name ASC, g.id ASC LIMIT ${take} OFFSET ${skip}`,
        prisma.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total FROM (${groups}) AS adoptable`,
    ]);
    return {
        items: rows.map((row) => ({
            id: row.id,
            name: row.name,
            member_count: row.member_count,
            default_abbreviation: row.lowest_sku === null ? null : abbreviationOf(row.lowest_sku),
        })),
        total: counted[0]?.total ?? 0, page, take, query,
    };
};

/** Lists the ACTIVE FG item members of a reference group with the sales of the last closed months (BR2, BR6). Throws NotFoundError for an unknown group. */
export const listReferenceMembers = async (
    groupId: string,
    query: QueryProdevReferenceMemberDTO,
): Promise<ResponseProdevReferenceMemberListDTO> => {
    await assertReferenceGroup(groupId);
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.FinishGoodForecastParamWhereInput = { forecast_group_id: groupId, item: REFERENCE_ITEM_WHERE };
    const [rows, total, months] = await Promise.all([
        prisma.finishGoodForecastParam.findMany({
            where, skip, take,
            orderBy: [{ item: { sku: "asc" } }, { item_id: "asc" }],
            select: {
                forecast_role: true,
                item: { select: { id: true, sku: true, name: true, gender: true, size: { select: { size: true } } } },
            },
        }),
        prisma.finishGoodForecastParam.count({ where }),
        loadSalesHistoryMonths(prisma),
    ]);

    const params = withItem(rows);
    // Closed months only: the current month is still open.
    const periods = periodsBefore(currentPeriod(), months);
    const sums = params.length === 0
        ? []
        : await prisma.itemIssuance.groupBy({
            by: ["item_id", "year", "month"],
            _sum: { qty: true },
            where: {
                item_id: { in: params.map((param) => param.item.id) },
                OR: periods.map((period) => ({ year: period.year, month: period.month })),
            },
        });
    const qtyByKey = new Map(sums.map((row) => [`${row.item_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));

    return {
        items: params.map((param) => ({
            item_id: param.item.id,
            sku: param.item.sku,
            name: param.item.name,
            role: param.forecast_role,
            status: "ACTIVE" as const,
            // An FG item without a gender counts as UNISEX, the default of the old FG.
            gender: param.item.gender ?? "UNISEX",
            size: param.item.size?.size ?? null,
            sales: periods.map((period) => ({ ...period, qty: qtyByKey.get(`${param.item.id}|${periodKey(period)}`) ?? 0 })),
        })),
        total, page, take, query,
    };
};

type ReferenceMember = {
    forecast_role: ResponseProdevFgOptionRowDTO["reference_role"];
    item: { id: string; sku: string; name: string; is_others: boolean; size: { size: number } | null };
};

const loadReferenceMembers = async (referenceGroupId: string): Promise<ReferenceMember[]> => {
    await assertReferenceGroup(referenceGroupId);
    const references = await prisma.finishGoodForecastParam.findMany({
        where: { forecast_group_id: referenceGroupId, item: REFERENCE_ITEM_WHERE },
        orderBy: [{ item: { sku: "asc" } }, { item_id: "asc" }],
        take: MAX_REFERENCE_ROWS + 1,
        select: {
            forecast_role: true,
            item: { select: { id: true, sku: true, name: true, is_others: true, size: { select: { size: true } } } },
        },
    });
    // One row more than the limit proves the limit is passed: a silent cut would hide members (S22).
    if (references.length > MAX_REFERENCE_ROWS) throw new BadRequestError(`Grup referensi punya lebih dari ${MAX_REFERENCE_ROWS} anggota`);
    return withItem(references);
};

const ADOPTED_ITEM_SELECT = {
    ...ROLE_CANDIDATE_SELECT, type: true, status: true, deleted_at: true,
} satisfies Prisma.ItemSelect;

type AdoptedItem = Prisma.ItemGetPayload<{ select: typeof ADOPTED_ITEM_SELECT }>;

/** Loads the group to adopt and checks BR5. 404 unknown group, 409 a Projection uses it, 400 not eligible. */
const loadAdoptedGroup = async (groupId: string): Promise<AdoptedItem[]> => {
    const group = await prisma.forecastGroup.findUnique({
        where: { id: groupId },
        select: {
            prodev_projection: { select: { id: true } },
            members: {
                orderBy: [{ item: { sku: "asc" } }, { item_id: "asc" }],
                // One row more than the limit proves the limit is passed (S22).
                take: MAX_PRODEV_MEMBERS + 1,
                select: { item: { select: ADOPTED_ITEM_SELECT } },
            },
        },
    });
    if (!group) throw new NotFoundError("Grup yang dipakai tidak ditemukan");
    if (group.prodev_projection) throw new ConflictError("Grup sudah dipakai Proyeksi lain");
    const items = withItem(group.members).map((member) => member.item);
    // A member without an item is an old FG row: the group is not adoptable (BR5).
    if (items.length !== group.members.length || !hasAdoptableMembers(items)) {
        throw new BadRequestError(`Grup hanya boleh berisi 1 sampai ${MAX_PRODEV_MEMBERS} FG New Launching`);
    }
    return items;
};

const matches = (row: ResponseProdevFgOptionRowDTO, search: string): boolean => {
    const needle = search.toLowerCase();
    const suggested = row.kind === "NEW_FG" ? row.suggested_sku : null;
    return [row.reference_sku, row.reference_name, suggested, row.fg?.sku, row.fg?.name]
        .some((text) => text != null && text.toLowerCase().includes(needle));
};

/**
 * Builds the step-2 rows (BR1): one row per reference member, in SKU order. A reference member that
 * is Others or has no role offers no new FG item. With an adopted group, its items fill the rows of their
 * role (`resolveRole`), lowest SKU first; another item of the role gets an extra row with that
 * reference item; an item whose role no reference member has comes last, with no reference.
 */
const buildStepTwoRows = (
    references: ReferenceMember[],
    adopted: AdoptedItem[],
    abbreviation: string,
): ResponseProdevFgOptionRowDTO[] => {
    const roles = suggestRoles(adopted);
    const used = new Set<string>();
    const toOption = (item: AdoptedItem) => ({
        item_id: item.id, sku: item.sku, name: item.name, suggested_role: roles.get(item.id) ?? null,
    });

    const referenceRows = references.flatMap((reference): ResponseProdevFgOptionRowDTO[] => {
        const role = reference.forecast_role;
        if (role === null || reference.item.is_others) return [];
        const base = {
            reference_item_id: reference.item.id,
            reference_sku: reference.item.sku,
            reference_name: reference.item.name,
            reference_role: role,
        };
        const filling = adopted.filter((item) => !used.has(item.id) && roles.get(item.id) === role);
        filling.forEach((item) => used.add(item.id));
        if (filling.length === 0) {
            return [{
                kind: "NEW_FG", ...base, reference_size: reference.item.size?.size ?? null, fg: null,
                suggested_sku: suggestSku(reference.item.sku, abbreviation), is_extra: false,
            }];
        }
        return filling.map((item, index) => ({
            kind: "ADOPTED", ...base, suggested_sku: null, fg: toOption(item), is_extra: index > 0,
        }));
    });
    const unmatchedRows = adopted
        .filter((item) => !used.has(item.id))
        .map((item): ResponseProdevFgOptionRowDTO => ({
            kind: "ADOPTED",
            reference_item_id: null, reference_sku: null, reference_name: null, reference_role: null,
            suggested_sku: null, fg: toOption(item), is_extra: false,
        }));
    return [...referenceRows, ...unmatchedRows];
};

/** Lists the step-2 rows (BR1) of a reference group, for a new group or an adopted one. Paged in memory: the rows are few and bounded. */
export const listFgOptions = async (query: QueryProdevFgOptionDTO): Promise<ResponseProdevFgOptionListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const [references, adopted] = await Promise.all([
        loadReferenceMembers(query.reference_group_id),
        query.adopt_group_id ? loadAdoptedGroup(query.adopt_group_id) : Promise.resolve<AdoptedItem[]>([]),
    ]);
    const rows = buildStepTwoRows(references, adopted, query.abbreviation);
    const found = query.search ? rows.filter((row) => matches(row, query.search ?? "")) : rows;
    return { items: found.slice(skip, skip + take), total: found.length, page, take, query };
};

// The line unit of a recipe row (BR37, BR39): the unit name and the value in the item unit. The rule of
// `production/recipe/recipe-write.shared.ts` `lineUnitFields`; a feature does not import another feature (A02).
const lineUnitFields = (
    row: { quantity: Prisma.Decimal; unit_id: number | null; component: { unit: { name: string } } },
    options: UnitOption[],
) => {
    const option = row.unit_id === null ? options[0] : options.find((entry) => entry.unit_id === row.unit_id);
    if (!option) throw new Error(`Recipe line unit ${row.unit_id} is not a unit of its component`);
    return {
        unit_id: row.unit_id,
        unit: row.unit_id === null ? row.component.unit.name : option.name,
        quantity_in_item_unit: formatRatio(quantityInItemUnit(row.quantity.toFixed(6), option.ratio)),
    };
};

/**
 * Returns the item recipe of one reference item (BR7): lines with units and "Hitung per ukuran", in one snapshot.
 * Throws NotFoundError for an item that is not an ACTIVE FG item and BadRequestError over 100 lines (ID7); nothing is cut.
 */
export const referenceRecipe = async (itemId: string): Promise<ResponseProdevReferenceRecipeDTO> =>
    prisma.$transaction(async (tx) => {
        const item = await tx.item.findFirst({ where: { ...REFERENCE_ITEM_WHERE, id: itemId }, select: { id: true, sku: true, name: true } });
        if (!item) throw new NotFoundError("FG referensi tidak ditemukan");
        const itemCount = await tx.productionRecipeLine.count({ where: { recipe_item_id: item.id } });
        if (itemCount > MAX_PRODEV_BOM_ITEMS) {
            throw new BadRequestError(`Resep FG referensi punya ${itemCount} bahan, maksimal ${MAX_PRODEV_BOM_ITEMS}`);
        }
        const lines = await tx.productionRecipeLine.findMany({
            where: { recipe_item_id: item.id },
            orderBy: { id: "asc" },
            include: { component: { include: { unit: true } } },
        });
        const trees = await readConversionTrees(tx, conversionIdsOf(lines.map((line) => line.component)));
        const optionsByItem = unitOptionsByComponent(lines.map((line) => line.component), trees);
        // BR11 of the recipe: a line whose component left the recipe rules stays visible and invalid; the save refuses it.
        const components = new Map<string, LockedItem>(lines.map((line) => [line.component_item_id, {
            id: line.component.id, sku: line.component.sku, name: line.component.name, type: line.component.type,
            status: line.component.status, deleted_at: line.component.deleted_at, version: line.component.version,
            is_others: line.component.is_others, plan_purchase: line.component.plan_purchase, unit: line.component.unit.name,
            unit_id: line.component.unit_id, unit_conversion_id: line.component.unit_conversion_id,
        }]));
        const refusals = componentRefusals(
            item.id,
            lines.map((line) => ({ component_item_id: line.component_item_id, quantity: Number(line.quantity), use_size_calc: line.use_size_calc })),
            components,
        );
        const reasonAt = new Map(refusals.map((refusal) => [refusal.index, refusal.reason]));
        return {
            item_id: item.id,
            sku: item.sku,
            name: item.name,
            item_count: itemCount,
            items: lines.map((line, index) => {
                const reason = reasonAt.get(index);
                const unitOptions = optionsOfComponent(optionsByItem, line.component_item_id);
                return {
                    id: line.id,
                    component_item_id: line.component_item_id,
                    component_sku: line.component.sku,
                    component_name: line.component.name,
                    component_unit: line.component.unit.name,
                    component_type: line.component.type,
                    quantity: Number(line.quantity),
                    ...lineUnitFields(line, unitOptions),
                    unit_options: unitOptions,
                    use_size_calc: line.use_size_calc,
                    valid: reason === undefined,
                    invalid_reason: reason === "TRASHED" || reason === "OTHERS" || reason === "NOT_BOUGHT" ? reason : null,
                };
            }),
        };
    }, READ_OPTIONS);

/**
 * Lists the items the item recipe accepts as a component (S9a api.md): a live item with Others off, an RM item or an FG item
 * with "Rencanakan Pembelian" on. This is the rule of the production recipe lookup (`production/recipe/recipe-lookup.shared.ts`),
 * which the save rule `componentReason` states; the test compares both. One statement for the page and its exact total (D09).
 */
export const listComponentOptions = async (query: QueryProdevComponentOptionDTO): Promise<ResponseProdevComponentOptionListDTO> =>
    prisma.$transaction(async (tx) => {
        const page = Number(query.page ?? 1);
        const { skip, take } = GetPagination(page, Number(query.take ?? 20));
        const conditions: Prisma.Sql[] = [
            Prisma.sql`i.deleted_at IS NULL`,
            Prisma.sql`i.is_others = FALSE`,
            Prisma.sql`(i.type = 'RM' OR (i.type = 'FG' AND i.plan_purchase = TRUE))`,
        ];
        if (query.search) {
            const pattern = `%${escapeLike(query.search)}%`;
            conditions.push(Prisma.sql`(i.sku ILIKE ${pattern} ESCAPE '\\' OR i.name ILIKE ${pattern} ESCAPE '\\')`);
        }
        const rows = await tx.$queryRaw<Array<{
            item_id: string | null; sku: string | null; name: string | null; unit: string | null; type: ItemType | null;
            unit_id: number | null; unit_conversion_id: number | null; total: number;
        }>>`
            WITH eligible AS (
                SELECT i.id, i.sku, i.name, i.type, i.unit_id, i.unit_conversion_id, u.name AS unit
                FROM items i
                JOIN units u ON u.id = i.unit_id
                WHERE ${Prisma.join(conditions, " AND ")}
            ),
            total AS (SELECT COUNT(*)::int AS total FROM eligible)
            SELECT p.id AS item_id, p.sku, p.name, p.unit, p.type, p.unit_id, p.unit_conversion_id, t.total
            FROM total t
            LEFT JOIN LATERAL (
                SELECT e.id, e.sku, e.name, e.unit, e.type, e.unit_id, e.unit_conversion_id
                FROM eligible e
                ORDER BY e.sku ASC, e.id ASC
                LIMIT ${take} OFFSET ${skip}
            ) p ON TRUE`;
        const pageRows = rows.flatMap((row) => (
            row.item_id === null || row.sku === null || row.name === null || row.unit === null || row.type === null || row.unit_id === null
                ? []
                : [{ item_id: row.item_id, sku: row.sku, name: row.name, unit: row.unit, type: row.type, unit_id: row.unit_id, unit_conversion_id: row.unit_conversion_id }]
        ));
        // The unit options of the page: one read of the levels in the same snapshot (D09).
        const trees = await readConversionTrees(tx, conversionIdsOf(pageRows));
        const optionsByItem = unitOptionsByComponent(
            pageRows.map((row) => ({ id: row.item_id, unit_id: row.unit_id, unit_conversion_id: row.unit_conversion_id, unit: { name: row.unit } })),
            trees,
        );
        const items = pageRows.map((row): ResponseProdevComponentOptionDTO => ({
            item_id: row.item_id,
            sku: row.sku,
            name: row.name,
            unit: row.unit,
            type: row.type,
            unit_options: optionsOfComponent(optionsByItem, row.item_id),
        }));
        return { items, total: rows[0]?.total ?? 0, page, take, query };
    }, READ_OPTIONS);
