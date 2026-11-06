import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { BadRequestError, NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { normalizeForecastGroupName, suggestForecastGroups } from "../../../../lib/planning/settings.bootstrap.engine.js";
import { currentPeriod, periodKey, periodsBefore } from "../internal/prodev.period.utils.js";
import {
    MAX_PRODEV_BOM_ITEMS,
    type QueryProdevFgOptionDTO,
    type QueryProdevReferenceGroupDTO,
    type QueryProdevReferenceMemberDTO,
    type QueryProdevRmOptionDTO,
    type ResponseListProdevFgOptionDTO,
    type ResponseListProdevReferenceGroupDTO,
    type ResponseListProdevReferenceMemberDTO,
    type ResponseListProdevRmOptionDTO,
    type ResponseProdevFgOptionRowDTO,
    type ResponseProdevReferenceBomDTO,
} from "./options.schema.js";

const DEFAULT_SALES_HISTORY_MONTHS = 3;
// A reference group is a handful of FG. The cap only bounds a bad data case (S22).
const MAX_REFERENCE_ROWS = 100;
const MAX_NAME_MATCHES = 200;

/** A reference FG is a live FG that sells (BR2). */
const referenceFgWhere = {
    deleted_at: null,
    status: { in: ["ACTIVE", "FAVOURITE"] },
} satisfies Prisma.FinishGoodWhereInput;

/** A candidate for a Projection: a live, non-Others FG with status NEW_LAUNCHING and no Projection yet (BR1). */
const candidateFgWhere = {
    status: "NEW_LAUNCHING",
    deleted_at: null,
    is_others: false,
    prodev_member: null,
} satisfies Prisma.FinishGoodWhereInput;

const referenceGroupNotFound = () => new NotFoundError("Grup referensi tidak ditemukan");

const assertReferenceGroup = async (groupId: string): Promise<void> => {
    const group = await prisma.forecastGroup.findUnique({ where: { id: groupId }, select: { id: true } });
    if (!group) throw referenceGroupNotFound();
};

const loadSalesHistoryMonths = async (): Promise<number> => {
    const setting = await prisma.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true } });
    return setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
};

/** Lists groups that have at least one ACTIVE or FAVOURITE member. Two queries per page. */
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
            orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
            select: { forecast_role: true, fg: { select: { id: true, slug: true, code: true, name: true, status: true } } },
        }),
        prisma.finishGoodForecastParam.count({ where }),
        loadSalesHistoryMonths(),
    ]);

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
            sales: periods.map((period) => ({ ...period, qty: qtyByKey.get(`${param.fg.id}|${periodKey(period)}`) ?? 0 })),
        })),
        total, page, take, query,
    };
};

type CandidateFg = {
    slug: string;
    code: string;
    name: string;
    category: { slug: string; name: string } | null;
    size: { size: number } | null;
};

const CANDIDATE_SELECT = {
    slug: true, code: true, name: true,
    category: { select: { slug: true, name: true } },
    size: { select: { size: true } },
} satisfies Prisma.FinishGoodSelect;

/** Role per FG slug, from the same suggestion the Forecast group bootstrap uses (`resolveRole`). */
const suggestRoles = (candidates: CandidateFg[]): Map<string, ResponseProdevFgOptionRowDTO["reference_role"]> => {
    const suggestion = suggestForecastGroups(candidates.map((fg) => ({
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        category_slug: fg.category?.slug ?? null,
        category_name: fg.category?.name ?? "",
        size: fg.size?.size ?? 0,
        distribution_percentage: 0,
        reference_distribution_percentage: null,
        safety_percentage: 0,
    })));
    return new Map(suggestion.groups.flatMap((group) => group.members.map((member) => [member.fg_slug, member.role] as const)));
};

const toFgOption = (fg: CandidateFg, role: ResponseProdevFgOptionRowDTO["reference_role"]) => ({
    fg_slug: fg.slug,
    fg_code: fg.code,
    fg_name: fg.name,
    suggested_role: role,
});

/**
 * Builds the step-2 rows (BR1): one row per reference member, filled with the FG of the same
 * normalized name and role. The lowest code fills the row; other matches become extra rows.
 * An FG fills one row only.
 */
const buildStepTwoRows = async (groupName: string, referenceGroupId: string): Promise<ResponseProdevFgOptionRowDTO[]> => {
    await assertReferenceGroup(referenceGroupId);
    const key = normalizeForecastGroupName(groupName);
    const [references, nameMatches] = await Promise.all([
        prisma.finishGoodForecastParam.findMany({
            where: { forecast_group_id: referenceGroupId, fg: referenceFgWhere },
            orderBy: [{ fg: { code: "asc" } }, { fg_id: "asc" }],
            take: MAX_REFERENCE_ROWS,
            select: { forecast_role: true, fg: { select: { slug: true, code: true, name: true } } },
        }),
        prisma.finishGood.findMany({
            where: { ...candidateFgWhere, name: { contains: key, mode: "insensitive" } },
            orderBy: [{ code: "asc" }, { id: "asc" }],
            take: MAX_NAME_MATCHES,
            select: CANDIDATE_SELECT,
        }),
    ]);
    const candidates = nameMatches.filter((fg) => normalizeForecastGroupName(fg.name) === key);
    const roles = suggestRoles(candidates);
    const used = new Set<string>();

    return references.flatMap((reference): ResponseProdevFgOptionRowDTO[] => {
        const role = reference.forecast_role;
        const matches = role === null
            ? []
            : candidates.filter((fg) => !used.has(fg.slug) && roles.get(fg.slug) === role);
        matches.forEach((fg) => used.add(fg.slug));
        const base = {
            reference_fg_slug: reference.fg.slug,
            reference_fg_code: reference.fg.code,
            reference_fg_name: reference.fg.name,
            reference_role: role,
        };
        if (matches.length === 0) return [{ ...base, fg: null, is_extra: false }];
        return matches.map((fg, index) => ({ ...base, fg: toFgOption(fg, role), is_extra: index > 0 }));
    });
};

/** Lists NEW_LAUNCHING FG without a Projection. With a group name and a reference group it adds the step-2 rows. */
export const listFgOptions = async (query: QueryProdevFgOptionDTO): Promise<ResponseListProdevFgOptionDTO> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.FinishGoodWhereInput = {
        ...candidateFgWhere,
        ...(query.search ? {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [fgs, total] = await Promise.all([
        prisma.finishGood.findMany({
            where, skip, take,
            orderBy: [{ code: "asc" }, { id: "asc" }],
            select: CANDIDATE_SELECT,
        }),
        prisma.finishGood.count({ where }),
    ]);
    // The role hint on the page uses the page's own FG as group mates. The rows below use every match.
    const roles = suggestRoles(fgs);
    const items = fgs.map((fg) => toFgOption(fg, roles.get(fg.slug) ?? null));
    const rows = query.group_name !== undefined && query.reference_group_id !== undefined
        ? await buildStepTwoRows(query.group_name, query.reference_group_id)
        : undefined;
    return { items, total, page, take, query, ...(rows ? { rows } : {}) };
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
export const listRmOptions = async (query: QueryProdevRmOptionDTO): Promise<ResponseListProdevRmOptionDTO> => {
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
