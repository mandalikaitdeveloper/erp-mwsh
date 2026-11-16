import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { abbreviationOf, suggestFgCode } from "../internal/prodev.code.utils.js";
import {
    ADOPTED_PARAM_SELECT, REFERENCE_FG_WHERE, REFERENCE_ITEM_WHERE, adoptableGroupsQuery, hasAdoptableMembers, loadSalesHistoryMonths,
    toAdoptedFg, type AdoptedFg,
} from "../internal/prodev.fg.shared.js";
import { currentPeriod, periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import { suggestRoles } from "../internal/prodev.role.utils.js";
import {
    MAX_PRODEV_BOM_ITEMS,
    type QueryProdevAdoptableGroupDTO,
    type QueryProdevFgOptionDTO,
    type QueryProdevReferenceGroupDTO,
    type QueryProdevReferenceMemberDTO,
    type QueryProdevRmOptionDTO,
    type ResponseListProdevAdoptableGroupDTO,
    type ResponseListProdevFgOptionDTO,
    type ResponseListProdevReferenceGroupDTO,
    type ResponseListProdevReferenceMemberDTO,
    type ResponseListProdevRmOptionDTO,
    type ResponseProdevFgOptionRowDTO,
    type ResponseProdevReferenceBomDTO,
} from "./options.schema.js";

// A reference group is a handful of FG. The cap only bounds a bad data case (S22).
const MAX_REFERENCE_ROWS = 100;

const referenceFgWhere = REFERENCE_FG_WHERE;

const referenceGroupNotFound = () => new NotFoundError("Grup referensi tidak ditemukan");

const assertReferenceGroup = async (groupId: string): Promise<void> => {
    const group = await prisma.forecastGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!group) throw referenceGroupNotFound();
};

/** Lists groups that have at least one ACTIVE member (an item with an active FG role). Two queries per page. */
export const listReferenceGroups = async (
    query: QueryProdevReferenceGroupDTO,
): Promise<ResponseListProdevReferenceGroupDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.ForecastGroupWhereInput = {
        members: { some: { fg: referenceFgWhere } },
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.forecastGroup.findMany({
            where, skip, take,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { id: true, name: true, _count: { select: { members: { where: { fg: referenceFgWhere } } } } },
        }),
        prisma.forecastGroup.count({ where }),
    ]);
    return {
        items: rows.map((row) => ({ id: row.id, name: row.name, member_count: row._count.members })),
        total, page, take, query,
    };
};

type AdoptableGroupRow = { id: string; name: string; member_count: number; lowest_code: string };

/** Lists the groups that a Projection can adopt (BR25), with the default code abbreviation. Two queries per page. */
export const listAdoptableGroups = async (
    query: QueryProdevAdoptableGroupDTO,
): Promise<ResponseListProdevAdoptableGroupDTO> => {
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
            default_abbreviation: abbreviationOf(row.lowest_code),
        })),
        total: counted[0]?.total ?? 0, page, take, query,
    };
};

/** Lists the members of a reference group with the sales of the last closed months. Throws NotFoundError for an unknown group. */
export const listReferenceMembers = async (
    groupId: string,
    query: QueryProdevReferenceMemberDTO,
): Promise<ResponseListProdevReferenceMemberDTO> => {
    await assertReferenceGroup(groupId);
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.FinishGoodForecastParamWhereInput = { forecast_group_id: groupId, fg: referenceFgWhere };
    const [params, total, months] = await Promise.all([
        prisma.finishGoodForecastParam.findMany({
            where, skip, take,
            orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
            select: { forecast_role: true, fg: { select: { gender: true, item: { select: { id: true, slug: true, sku: true, name: true } } } } },
        }),
        prisma.finishGoodForecastParam.count({ where }),
        loadSalesHistoryMonths(prisma),
    ]);

    // Closed months only: the current month is still open.
    const periods = periodsBefore(currentPeriod(), months);
    const sums = params.length === 0
        ? []
        : await prisma.itemIssuance.groupBy({
            by: ["item_id", "year", "month"],
            _sum: { qty: true },
            where: {
                item_id: { in: params.map((param) => param.fg.item.id) },
                OR: periods.map((period) => ({ year: period.year, month: period.month })),
            },
        });
    const qtyByKey = new Map(sums.map((row) => [`${row.item_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));

    return {
        items: params.map((param) => ({
            fg_slug: param.fg.item.slug,
            fg_code: param.fg.item.sku,
            fg_name: param.fg.item.name,
            role: param.forecast_role,
            // FAVOURITE is gone (IM3): every reference member is an ACTIVE item.
            status: "ACTIVE" as const,
            gender: param.fg.gender,
            sales: periods.map((period) => ({ ...period, qty: qtyByKey.get(`${param.fg.item.id}|${periodKey(period)}`) ?? 0 })),
        })),
        total, page, take, query,
    };
};

type ReferenceMember = {
    forecast_role: ResponseProdevFgOptionRowDTO["reference_role"];
    fg: { slug: string; code: string; name: string; is_others: boolean };
};

type ReferenceMemberRow = { forecast_role: ReferenceMember["forecast_role"]; fg: { item: { slug: string; sku: string; name: string; is_others: boolean } } };
const toReferenceMember = (row: ReferenceMemberRow): ReferenceMember => ({
    forecast_role: row.forecast_role,
    fg: { slug: row.fg.item.slug, code: row.fg.item.sku, name: row.fg.item.name, is_others: row.fg.item.is_others },
});

const loadReferenceMembers = async (referenceGroupId: string): Promise<ReferenceMember[]> => {
    await assertReferenceGroup(referenceGroupId);
    const references = await prisma.finishGoodForecastParam.findMany({
        where: { forecast_group_id: referenceGroupId, fg: referenceFgWhere },
        orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
        take: MAX_REFERENCE_ROWS + 1,
        select: { forecast_role: true, fg: { select: { item: { select: { slug: true, sku: true, name: true, is_others: true } } } } },
    });
    // One row more than the limit proves the limit is passed: a silent cut would hide members (S22).
    if (references.length > MAX_REFERENCE_ROWS) throw new BadRequestError(`Grup referensi punya lebih dari ${MAX_REFERENCE_ROWS} anggota`);
    return references.map(toReferenceMember);
};

/** Loads the group to adopt and checks BR25. 404 unknown group, 409 a Projection uses it, 400 not eligible. */
const loadAdoptedGroup = async (groupId: string): Promise<AdoptedFg[]> => {
    const group = await prisma.forecastGroup.findUnique({
        where: { id: groupId },
        select: {
            prodev_projection: { select: { id: true } },
            members: {
                orderBy: [{ fg: { item: { sku: "asc" } } }, { fg_id: "asc" }],
                // One row more than the limit proves the limit is passed (S22).
                take: MAX_PRODEV_MEMBERS + 1,
                select: ADOPTED_PARAM_SELECT,
            },
        },
    });
    if (!group) throw new NotFoundError("Grup yang dipakai tidak ditemukan");
    if (group.prodev_projection) throw new ConflictError("Grup sudah dipakai Proyeksi lain");
    const fgs = group.members.map(toAdoptedFg);
    if (!hasAdoptableMembers(fgs)) {
        throw new BadRequestError(`Grup hanya boleh berisi 1 sampai ${MAX_PRODEV_MEMBERS} FG New Launching tanpa peran RM`);
    }
    return fgs;
};

const matches = (row: ResponseProdevFgOptionRowDTO, search: string): boolean => {
    const needle = search.toLowerCase();
    return [row.reference_fg_code, row.reference_fg_name, row.suggested_code, row.fg?.fg_code, row.fg?.fg_name]
        .some((text) => text != null && text.toLowerCase().includes(needle));
};

/**
 * Builds the step-2 rows (BR1): one row per reference member, in code order. A reference member that
 * is Others or has no role offers no new FG. With an adopted group, its FG fill the rows of their
 * role (`resolveRole`), lowest code first; another FG of the role gets an extra row with that
 * reference FG; an FG whose role no reference member has comes last, with no reference.
 */
const buildStepTwoRows = (
    references: ReferenceMember[],
    adopted: AdoptedFg[],
    abbreviation: string,
): ResponseProdevFgOptionRowDTO[] => {
    const roles = suggestRoles(adopted);
    const used = new Set<string>();
    const toOption = (fg: AdoptedFg) => ({
        fg_slug: fg.slug, fg_code: fg.code, fg_name: fg.name, suggested_role: roles.get(fg.slug) ?? null,
    });

    const referenceRows = references.flatMap((reference): ResponseProdevFgOptionRowDTO[] => {
        const role = reference.forecast_role;
        if (role === null || reference.fg.is_others) return [];
        const base = {
            reference_fg_slug: reference.fg.slug,
            reference_fg_code: reference.fg.code,
            reference_fg_name: reference.fg.name,
            reference_role: role,
        };
        const filling = adopted.filter((fg) => !used.has(fg.slug) && roles.get(fg.slug) === role);
        filling.forEach((fg) => used.add(fg.slug));
        if (filling.length === 0) {
            return [{ kind: "NEW_FG", ...base, fg: null, suggested_code: suggestFgCode(reference.fg.code, abbreviation), is_extra: false }];
        }
        return filling.map((fg, index) => ({
            kind: "ADOPTED", ...base, suggested_code: null, fg: toOption(fg), is_extra: index > 0,
        }));
    });
    const unmatchedRows = adopted
        .filter((fg) => !used.has(fg.slug))
        .map((fg): ResponseProdevFgOptionRowDTO => ({
            kind: "ADOPTED",
            reference_fg_slug: null, reference_fg_code: null, reference_fg_name: null, reference_role: null,
            suggested_code: null, fg: toOption(fg), is_extra: false,
        }));
    return [...referenceRows, ...unmatchedRows];
};

/** Lists the step-2 rows (BR1) of a reference group, for a new group or an adopted one. Paged in memory: the rows are few and bounded. */
export const listFgOptions = async (query: QueryProdevFgOptionDTO): Promise<ResponseListProdevFgOptionDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const [references, adopted] = await Promise.all([
        loadReferenceMembers(query.reference_group_id),
        query.adopt_group_id ? loadAdoptedGroup(query.adopt_group_id) : Promise.resolve<AdoptedFg[]>([]),
    ]);
    const rows = buildStepTwoRows(references, adopted, query.abbreviation);
    const found = query.search ? rows.filter((row) => matches(row, query.search ?? "")) : rows;
    return { items: found.slice(skip, skip + take), total: found.length, page, take, query };
};

/** Returns the BOM of one reference FG. Throws BadRequestError over 200 lines and NotFoundError for an FG that cannot be a reference. */
export const referenceBom = async (fgSlug: string): Promise<ResponseProdevReferenceBomDTO> => {
    const row = await prisma.item.findFirst({
        where: { ...REFERENCE_ITEM_WHERE, slug: fgSlug },
        select: {
            slug: true, sku: true, name: true,
            fg_detail: {
                select: {
                    recipe: {
                        select: {
                            _count: { select: { items: true } },
                            items: {
                                orderBy: { id: "asc" },
                                take: MAX_PRODEV_BOM_ITEMS,
                                select: {
                                    quantity: true,
                                    use_size_calc: true,
                                    rm: { select: { item: { select: { slug: true, name: true, sku: true, unit: { select: { name: true } } } } } },
                                },
                            },
                        },
                    },
                },
            },
        },
    });
    if (!row) throw new NotFoundError("FG referensi tidak ditemukan");
    const fg = { slug: row.slug, code: row.sku, name: row.name, recipe: row.fg_detail?.recipe ?? null };
    const itemCount = fg.recipe?._count.items ?? 0;
    if (itemCount > MAX_PRODEV_BOM_ITEMS) {
        throw new BadRequestError(`BOM FG referensi punya ${itemCount} bahan baku, maksimal ${MAX_PRODEV_BOM_ITEMS}`);
    }
    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        item_count: itemCount,
        items: (fg.recipe?.items ?? []).map((item) => ({
            rm_slug: item.rm.item.slug,
            rm_name: item.rm.item.name,
            rm_barcode: item.rm.item.sku,
            rm_unit: item.rm.item.unit?.name ?? null,
            quantity: Number(item.quantity),
            use_size_calc: item.use_size_calc,
        })),
    };
};

/** Lists RM for the BOM combobox: items with an active RM role, not in Trash, not Others. Two queries per page. */
export const listRmOptions = async (query: QueryProdevRmOptionDTO): Promise<ResponseListProdevRmOptionDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.ItemWhereInput = {
        deleted_at: null,
        is_others: false,
        rm_detail: { is: { removed_at: null } },
        ...(query.search ? {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { sku: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.item.findMany({
            where, skip, take,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true, sku: true, unit: { select: { name: true } } },
        }),
        prisma.item.count({ where }),
    ]);
    return {
        items: rows.map((row) => ({ slug: row.slug, name: row.name, barcode: row.sku, unit: row.unit?.name ?? null })),
        total, page, take, query,
    };
};
