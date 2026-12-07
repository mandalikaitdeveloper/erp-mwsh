import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { findLineUnitUsage, lineUnitInUseError } from "../../../../lib/recipe-usage.js";
import { isPrismaForeignKeyError, isPrismaNotFoundError, isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import { unitValuesInTreeOrder as sharedUnitValuesInTreeOrder, type UnitValue } from "@erp/shared/lib/unit-ratio";
import { divideRatio, formatRatio, multiplyRatio, parseRatio, type Ratio } from "../../../../lib/unit-ratio.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import {
    UNIT_CONVERSION_MAX_LEVELS,
    type QueryConvertUnitDTO,
    type QueryUnitConversionDTO,
    type RequestCreateUnitConversionDTO,
    type RequestUpdateUnitConversionDTO,
    type ResponseConvertUnitDTO,
    type ResponseUnitConversionDTO,
    type ResponseUnitConversionListItemDTO,
} from "./unit-conversion.schema.js";

const NOT_IN_CONVERSION_MESSAGE = "Satuan tidak ada di konversi ini";
const UNIT_REF = { select: { id: true, name: true } } as const;

const DETAIL_INCLUDE = {
    base_unit: UNIT_REF,
    levels: {
        orderBy: { id: "asc" },
        select: {
            parent_quantity: true,
            child_quantity: true,
            parent_unit: UNIT_REF,
            child_unit: UNIT_REF,
        },
    },
    _count: { select: { items: true } },
} satisfies Prisma.UnitConversionInclude;

type ConversionRow = Prisma.UnitConversionGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type LevelBody = RequestCreateUnitConversionDTO["levels"][number];
type ConversionBody = RequestCreateUnitConversionDTO;
type Issue = { code: "custom"; path: Array<string | number>; message: string };

// The old and the new detail of one save. The controller logs both (BR9).
export type UnitConversionChange = { before: ResponseUnitConversionDTO; after: ResponseUnitConversionDTO };
// The deleted detail goes to the activity log (data.md → Delete strategy).
export type UnitConversionRemoval = { deleted: number; before: ResponseUnitConversionDTO };

const ONE: Ratio = { n: 1n, d: 1n };

const invalid = (issues: Issue[], message = "Validasi gagal"): ValidationError =>
    new ValidationError(message, issues);

const issue = (path: Array<string | number>, message: string): Issue => ({ code: "custom", path, message });

const staleVersion = (): ConflictError =>
    new ConflictError("Konversi sudah berubah. Muat ulang lalu coba lagi.", "STALE_VERSION");

const nameTaken = (): ConflictError =>
    new ConflictError("Nama konversi sudah dipakai", "UNIT_CONVERSION_NAME_TAKEN", [
        issue(["name"], "Nama konversi sudah dipakai"),
    ]);

const baseUnitUsed = (): ConflictError =>
    new ConflictError("Satuan dasar tidak bisa diubah selama item memakai konversi ini", "UNIT_CONVERSION_BASE_LOCKED", [
        issue(["base_unit_id"], "Satuan dasar tidak bisa diubah selama item memakai konversi ini"),
    ]);

const inUse = (itemCount: number): ConflictError =>
    new ConflictError(`Konversi masih digunakan oleh ${itemCount} item`, "UNIT_CONVERSION_IN_USE");

const notFound = (): NotFoundError => new NotFoundError("Konversi tidak ditemukan");

const unitMissing = (): ValidationError =>
    invalid([issue(["levels"], "Satuan tidak ditemukan")]);

// Every unit but the base unit, depth first in row order, with its exact value in the base unit.
// The walk is the shared helper (recipe BR39 reads the same one); the stored decimals go in as exact text.
const unitValuesInTreeOrder = (row: ConversionRow): UnitValue[] =>
    sharedUnitValuesInTreeOrder({
        base_unit: row.base_unit,
        levels: row.levels.map((level) => ({
            parent_unit: level.parent_unit,
            parent_quantity: level.parent_quantity.toFixed(),
            child_unit: level.child_unit,
            child_quantity: level.child_quantity.toFixed(),
        })),
    });

const mapDetail = (row: ConversionRow): ResponseUnitConversionDTO => ({
    id: row.id,
    name: row.name,
    base_unit: row.base_unit,
    levels: row.levels.map((level) => ({
        parent_unit: level.parent_unit,
        parent_quantity: level.parent_quantity.toNumber(),
        child_unit: level.child_unit,
        child_quantity: level.child_quantity.toNumber(),
    })),
    units: unitValuesInTreeOrder(row).map(({ unit, value }) => ({ unit, value_in_base: formatRatio(value) })),
    item_count: row._count.items,
    version: row.version,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
});

// The tree check runs on the body alone, before the transaction (N4). A parent is the base unit or the
// child of an earlier row; a child is neither the base unit, its own parent, nor a unit seen before (BR2, BR3, BR10).
const treeIssues = (body: ConversionBody): Issue[] => {
    const issues: Issue[] = [];
    if (body.levels.length > UNIT_CONVERSION_MAX_LEVELS) {
        issues.push(issue(["levels"], "Konversi maksimal berisi 20 satuan"));
    }
    const known = new Set<number>([body.base_unit_id]);
    body.levels.forEach((row: LevelBody, index) => {
        if (!known.has(row.parent_unit_id)) {
            issues.push(issue(["levels", index, "parent_unit_id"], "Satuan induk harus satuan dasar atau satuan anak dari level sebelumnya"));
        }
        if (row.child_unit_id === row.parent_unit_id) {
            issues.push(issue(["levels", index, "child_unit_id"], "Satuan anak tidak boleh sama dengan satuan induk"));
        } else if (row.child_unit_id === body.base_unit_id) {
            issues.push(issue(["levels", index, "child_unit_id"], "Satuan dasar tidak boleh menjadi satuan anak"));
        } else if (known.has(row.child_unit_id)) {
            issues.push(issue(["levels", index, "child_unit_id"], "Satuan sudah ada di konversi ini"));
        }
        known.add(row.child_unit_id);
    });
    return issues;
};

// One query checks every unit id of the body (D09).
const unknownUnitIssues = async (body: ConversionBody): Promise<Issue[]> => {
    const wanted = new Set<number>([body.base_unit_id]);
    for (const row of body.levels) {
        wanted.add(row.parent_unit_id);
        wanted.add(row.child_unit_id);
    }
    const found = new Set(
        (await prisma.unit.findMany({ where: { id: { in: [...wanted] } }, select: { id: true } })).map((unit) => unit.id),
    );

    const issues: Issue[] = [];
    const check = (unitId: number, path: Array<string | number>): void => {
        if (!found.has(unitId)) issues.push(issue(path, "Satuan tidak ditemukan"));
    };
    check(body.base_unit_id, ["base_unit_id"]);
    body.levels.forEach((row, index) => {
        check(row.parent_unit_id, ["levels", index, "parent_unit_id"]);
        check(row.child_unit_id, ["levels", index, "child_unit_id"]);
    });
    return issues;
};

const assertValidBody = async (body: ConversionBody): Promise<void> => {
    const issues = [...await unknownUnitIssues(body), ...treeIssues(body)];
    if (issues.length > 0) throw invalid(issues);
};

const levelRows = (conversionId: number, body: ConversionBody): Prisma.UnitConversionLevelCreateManyInput[] =>
    body.levels.map((row) => ({
        conversion_id: conversionId,
        parent_unit_id: row.parent_unit_id,
        parent_quantity: row.parent_quantity,
        child_unit_id: row.child_unit_id,
        child_quantity: row.child_quantity,
    }));

// The units a body keeps: the base unit and every unit of its levels (BR18).
const unitIdsOf = (body: ConversionBody): number[] => [
    ...new Set([body.base_unit_id, ...body.levels.flatMap((row) => [row.parent_unit_id, row.child_unit_id])]),
];

// The unique index on lower(name) decides a duplicate name (BR1, D13, AB2).
// A restricting FK (P2003, P2039 for RESTRICT, SQLSTATE 23001) on a write means a unit vanished after the tree check.
// Prisma reports the expression index by its name only (meta.driverAdapterError.cause).
const NAME_INDEX = "unit_conversions_name_lower_key";
const isNameIndexViolation = (error: unknown): boolean =>
    isPrismaUniqueError(error) && JSON.stringify((error as { meta?: unknown }).meta ?? {}).includes(NAME_INDEX);

const mapWriteError = (error: unknown): unknown => {
    if (isNameIndexViolation(error)) return nameTaken();
    if (isPrismaForeignKeyError(error)) return unitMissing();
    return error;
};

export const list = async (
    query: QueryUnitConversionDTO,
): Promise<PaginatedResponse<ResponseUnitConversionListItemDTO, QueryUnitConversionDTO>> => {
    const page = Number(query.page ?? 1);
    const { skip, take } = GetPagination(page, Number(query.take ?? 20));
    const where: Prisma.UnitConversionWhereInput = {
        ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
        ...(query.base_unit_id !== undefined ? { base_unit_id: query.base_unit_id } : {}),
    };

    const [rows, total] = await Promise.all([
        prisma.unitConversion.findMany({
            where,
            orderBy: [{ name: "asc" }, { id: "asc" }],
            skip,
            take,
            select: {
                id: true,
                name: true,
                updated_at: true,
                base_unit: UNIT_REF,
                _count: { select: { levels: true, items: true } },
            },
        }),
        prisma.unitConversion.count({ where }),
    ]);

    return {
        items: rows.map((row) => ({
            id: row.id,
            name: row.name,
            base_unit: row.base_unit,
            // The base unit counts as one unit (BR18).
            unit_count: row._count.levels + 1,
            item_count: row._count.items,
            updated_at: row.updated_at,
        })),
        total,
        page,
        take,
        query,
    };
};

const findRow = async (client: Prisma.TransactionClient | typeof prisma, id: number): Promise<ConversionRow | null> =>
    client.unitConversion.findUnique({ where: { id }, include: DETAIL_INCLUDE });

/** Reads one conversion with its levels and counts. Throws NotFoundError when the id does not exist. */
export const detail = async (id: number): Promise<ResponseUnitConversionDTO> => {
    const row = await findRow(prisma, id);
    if (!row) throw notFound();
    return mapDetail(row);
};

// "Cek hitung": q × value(from) / value(to), exact; only the shown value rounds (BR5, BR6, BR15).
/** Converts a quantity between two units of one conversion. Throws NotFoundError for a missing conversion or ValidationError when a unit is not in it. */
export const convert = async (id: number, query: QueryConvertUnitDTO): Promise<ResponseConvertUnitDTO> => {
    const row = await findRow(prisma, id);
    if (!row) throw notFound();

    const units = new Map<number, UnitValue>([[row.base_unit.id, { unit: row.base_unit, value: ONE }]]);
    for (const entry of unitValuesInTreeOrder(row)) units.set(entry.unit.id, entry);

    const from = units.get(query.from_unit_id);
    const to = units.get(query.to_unit_id);
    if (!from || !to) {
        const issues = [
            ...(from ? [] : [issue(["from_unit_id"], NOT_IN_CONVERSION_MESSAGE)]),
            ...(to ? [] : [issue(["to_unit_id"], NOT_IN_CONVERSION_MESSAGE)]),
        ];
        throw invalid(issues, NOT_IN_CONVERSION_MESSAGE);
    }

    const value = divideRatio(multiplyRatio(parseRatio(query.quantity), from.value), to.value);
    return { quantity: query.quantity, from_unit: from.unit, to_unit: to.unit, value: formatRatio(value) };
};

/** Creates a conversion with its levels in one transaction. Throws ValidationError for a bad body or ConflictError for a taken name. */
export const create = async (
    data: RequestCreateUnitConversionDTO,
    actorEmail: string,
): Promise<ResponseUnitConversionDTO> => {
    const body: ConversionBody = { ...data, name: data.name.trim() };
    await assertValidBody(body);

    try {
        const row = await prisma.$transaction(async (tx) => {
            const created = await tx.unitConversion.create({
                data: { name: body.name, base_unit_id: body.base_unit_id, updated_by: actorEmail },
                select: { id: true },
            });
            await tx.unitConversionLevel.createMany({ data: levelRows(created.id, body) });
            return tx.unitConversion.findUniqueOrThrow({ where: { id: created.id }, include: DETAIL_INCLUDE });
        });
        return mapDetail(row);
    } catch (error) {
        throw mapWriteError(error);
    }
};

// D12: one conditional update on the version decides; the levels are replaced as a set in the same transaction (N4).
/** Updates a conversion and replaces its levels. Throws NotFoundError, ValidationError, or ConflictError (stale version, taken name, base unit in use). */
export const update = async (
    id: number,
    data: RequestUpdateUnitConversionDTO,
    actorEmail: string,
): Promise<UnitConversionChange> => {
    const body: ConversionBody = { ...data, name: data.name.trim() };
    await assertValidBody(body);

    try {
        return await prisma.$transaction(async (tx) => {
            const before = await findRow(tx, id);
            if (!before) throw notFound();
            if (before.version !== data.version) throw staleVersion();
            // BR11: an item keeps the base unit of its conversion. The composite FK is the last guard (D13).
            if (before.base_unit.id !== body.base_unit_id && before._count.items > 0) throw baseUnitUsed();

            const updated = await tx.unitConversion.updateMany({
                where: { id, version: data.version },
                data: { name: body.name, base_unit_id: body.base_unit_id, updated_by: actorEmail, version: { increment: 1 } },
            });
            if (updated.count !== 1) throw staleVersion();
            // BR46, N6: the row lock above serializes this check with a recipe save (its `FOR SHARE`). A unit that a line uses stays.
            const usage = await findLineUnitUsage(tx, { conversionId: id, keptUnitIds: unitIdsOf(body) });
            if (usage.length > 0) throw lineUnitInUseError(usage);

            await tx.unitConversionLevel.deleteMany({ where: { conversion_id: id } });
            await tx.unitConversionLevel.createMany({ data: levelRows(id, body) });

            const after = await tx.unitConversion.findUniqueOrThrow({ where: { id }, include: DETAIL_INCLUDE });
            return { before: mapDetail(before), after: mapDetail(after) };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError || error instanceof ValidationError) throw error;
        // A parallel item save that wins the race makes the base unit change fail on the composite FK (D14).
        if (isPrismaForeignKeyError(error)) throw await foreignKeyUpdateError(id, body.base_unit_id);
        throw mapWriteError(error);
    }
};

// The FK failed on the base unit change, or a unit vanished. A used conversion explains the first case.
const foreignKeyUpdateError = async (id: number, baseUnitId: number): Promise<ConflictError | ValidationError> => {
    const current = await prisma.unitConversion.findUnique({ where: { id }, select: { base_unit_id: true, _count: { select: { items: true } } } });
    return current && current.base_unit_id !== baseUnitId && current._count.items > 0 ? baseUnitUsed() : unitMissing();
};

/** Deletes a conversion that no item uses. Throws NotFoundError for a missing id or ConflictError (409) when an item uses it. */
export const remove = async (id: number): Promise<UnitConversionRemoval> => {
    try {
        return await prisma.$transaction(async (tx) => {
            const row = await findRow(tx, id);
            if (!row) throw notFound();
            if (row._count.items > 0) throw inUse(row._count.items);

            await tx.unitConversion.delete({ where: { id } });
            return { deleted: 1, before: mapDetail(row) };
        });
    } catch (error) {
        if (error instanceof NotFoundError || error instanceof ConflictError) throw error;
        if (isPrismaNotFoundError(error)) throw notFound();
        // An item save that wins the race makes the delete fail on the composite FK (BR12, D14, AB3).
        if (isPrismaForeignKeyError(error)) throw await foreignKeyDeleteError(id);
        throw error;
    }
};

const foreignKeyDeleteError = async (id: number): Promise<ConflictError | NotFoundError> => {
    const current = await prisma.unitConversion.findUnique({ where: { id }, select: { _count: { select: { items: true } } } });
    return current ? inUse(Math.max(current._count.items, 1)) : notFound();
};
