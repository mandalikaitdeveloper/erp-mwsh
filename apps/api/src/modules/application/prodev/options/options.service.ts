import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { MAX_PRODEV_MEMBERS } from "@erp/shared/prodev/prodev.fields";
import { abbreviationOf, suggestFgCode } from "../internal/prodev.code.utils.js";
import {
    REFERENCE_FG_WHERE, adoptableGroupsQuery, hasAdoptableMembers, loadSalesHistoryMonths, withFinishGood,
} from "../internal/prodev.fg.shared.js";
import { currentPeriod, periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import { ROLE_CANDIDATE_SELECT, suggestRoles } from "../internal/prodev.role.utils.js";
import {
    MAX_PRODEV_BOM_ITEMS,
    type QueryProdevAdoptableGroupDTO,
    type QueryProdevFgOptionDTO,
    type QueryProdevReferenceGroupDTO,
    type QueryProdevReferenceMemberDTO,
    type QueryProdevRmOptionDTO,
    type ResponseProdevAdoptableGroupListDTO,
    type ResponseProdevFgOptionListDTO,
    type ResponseProdevReferenceGroupListDTO,
    type ResponseProdevReferenceMemberListDTO,
    type ResponseProdevRmOptionListDTO,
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

/** Lists groups that have at least one ACTIVE or FAVOURITE member. Two queries per page. */
export const listReferenceGroups = async (
    query: QueryProdevReferenceGroupDTO,
): Promise<ResponseProdevReferenceGroupListDTO> => {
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
            default_abbreviation: abbreviationOf(row.lowest_code),
        })),
        total: counted[0]?.total ?? 0, page, take, query,
    };
};

/** Lists the members of a reference group with the sales of the last closed months. Throws NotFoundError for an unknown group. */
export const listReferenceMembers = async (
    groupId: string,
    query: QueryProdevReferenceMemberDTO,
): Promise<ResponseProdevReferenceMemberListDTO> => {
    await assertReferenceGroup(groupId);
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.FinishGoodForecastParamWhereInput = { forecast_group_id: groupId, item_id: null, fg: referenceFgWhere };
    const [rows, total, months] = await Promise.all([
        prisma.finishGoodForecastParam.findMany({
            where, skip, take,
            orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
            select: { forecast_role: true, fg: { select: { id: true, slug: true, code: true, name: true, status: true, gender: true } } },
        }),
        prisma.finishGoodForecastParam.count({ where }),
        loadSalesHistoryMonths(prisma),
    ]);

    const params = withFinishGood(rows);
    // Closed months only: the current month is still open.
    const periods = periodsBefore(currentPeriod(), months);
    const sums = params.length === 0
        ? []
        : await prisma.fGIssuance.groupBy({
            by: ["fg_id", "year", "month"],
            _sum: { qty: true },
            where: {
                fg_id: { in: params.map((param) => param.fg.id) },
                OR: periods.map((period) => ({ year: period.year, month: period.month })),
            },
        });
    const qtyByKey = new Map(sums.map((row) => [`${row.fg_id}|${periodKey(row)}`, Number(row._sum.qty ?? 0)]));

    return {
        items: params.map((param) => ({
            fg_slug: param.fg.slug,
            fg_code: param.fg.code,
            fg_name: param.fg.name,
            role: param.forecast_role,
            status: param.fg.status === "FAVOURITE" ? "FAVOURITE" : "ACTIVE",
            gender: param.fg.gender,
            sales: periods.map((period) => ({ ...period, qty: qtyByKey.get(`${param.fg.id}|${periodKey(period)}`) ?? 0 })),
        })),
        total, page, take, query,
    };
};

type ReferenceMember = {
    forecast_role: ResponseProdevFgOptionRowDTO["reference_role"];
    fg: { slug: string; code: string; name: string; is_others: boolean };
};

const loadReferenceMembers = async (referenceGroupId: string): Promise<ReferenceMember[]> => {
    await assertReferenceGroup(referenceGroupId);
    const references = await prisma.finishGoodForecastParam.findMany({
        where: { forecast_group_id: referenceGroupId, item_id: null, fg: referenceFgWhere },
        orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
        take: MAX_REFERENCE_ROWS + 1,
        select: { forecast_role: true, fg: { select: { slug: true, code: true, name: true, is_others: true } } },
    });
    // One row more than the limit proves the limit is passed: a silent cut would hide members (S22).
    if (references.length > MAX_REFERENCE_ROWS) throw new BadRequestError(`Grup referensi punya lebih dari ${MAX_REFERENCE_ROWS} anggota`);
    return withFinishGood(references);
};

const ADOPTED_FG_SELECT = {
    ...ROLE_CANDIDATE_SELECT, status: true, deleted_at: true, is_others: true,
} satisfies Prisma.FinishGoodSelect;

type AdoptedFg = Prisma.FinishGoodGetPayload<{ select: typeof ADOPTED_FG_SELECT }>;

/** Loads the group to adopt and checks BR25. 404 unknown group, 409 a Projection uses it, 400 not eligible. */
const loadAdoptedGroup = async (groupId: string): Promise<AdoptedFg[]> => {
    const group = await prisma.forecastGroup.findUnique({
        where: { id: groupId },
        select: {
            prodev_projection: { select: { id: true } },
            members: {
                orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
                // One row more than the limit proves the limit is passed (S22).
                take: MAX_PRODEV_MEMBERS + 1,
                select: { fg: { select: ADOPTED_FG_SELECT } },
            },
        },
    });
    if (!group) throw new NotFoundError("Grup yang dipakai tidak ditemukan");
    if (group.prodev_projection) throw new ConflictError("Grup sudah dipakai Proyeksi lain");
    const fgs = withFinishGood(group.members).map((member) => member.fg);
    // A member without an FG is an item row (S8): the group is not adoptable (BR5).
    if (fgs.length !== group.members.length || !hasAdoptableMembers(fgs)) {
        throw new BadRequestError(`Grup hanya boleh berisi 1 sampai ${MAX_PRODEV_MEMBERS} FG New Launching`);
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
export const listFgOptions = async (query: QueryProdevFgOptionDTO): Promise<ResponseProdevFgOptionListDTO> => {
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
    const fg = await prisma.finishGood.findFirst({
        where: { ...referenceFgWhere, slug: fgSlug },
        select: {
            slug: true, code: true, name: true,
            recipe: {
                select: {
                    _count: { select: { items: true } },
                    items: {
                        orderBy: { id: "asc" },
                        take: MAX_PRODEV_BOM_ITEMS,
                        select: {
                            quantity: true,
                            use_size_calc: true,
                            rm: { select: { slug: true, name: true, barcode: true, unit: { select: { name: true } } } },
                        },
                    },
                },
            },
        },
    });
    if (!fg) throw new NotFoundError("FG referensi tidak ditemukan");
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
            rm_slug: item.rm.slug,
            rm_name: item.rm.name,
            rm_barcode: item.rm.barcode,
            rm_unit: item.rm.unit?.name ?? null,
            quantity: Number(item.quantity),
            use_size_calc: item.use_size_calc,
        })),
    };
};

/** Lists RM for the BOM combobox: not deleted, not Others. Two queries per page. */
export const listRmOptions = async (query: QueryProdevRmOptionDTO): Promise<ResponseProdevRmOptionListDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.RawMaterialWhereInput = {
        deleted_at: null,
        is_others: false,
        ...(query.search ? {
            OR: [
                { name: { contains: query.search, mode: "insensitive" } },
                { barcode: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.rawMaterial.findMany({
            where, skip, take,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { slug: true, name: true, barcode: true, unit: { select: { name: true } } },
        }),
        prisma.rawMaterial.count({ where }),
    ]);
    return {
        items: rows.map((row) => ({ slug: row.slug, name: row.name, barcode: row.barcode, unit: row.unit?.name ?? null })),
        total, page, take, query,
    };
};
