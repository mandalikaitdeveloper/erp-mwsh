import type { Prisma } from "@prisma/client";
import { BadRequestError } from "./errors.js";
import { normalizeSlug } from "./utils/normalize-slug.js";

const MAX_SLUG_ATTEMPTS = 100;

const toBase = (name: string): string => {
    const base = normalizeSlug(name);
    if (!base) {
        throw new BadRequestError("Nama FG tidak menghasilkan slug yang valid");
    }
    return base;
};

const readTakenSlugs = async (tx: Prisma.TransactionClient, bases: string[]): Promise<Set<string>> => {
    const rows = await tx.finishGood.findMany({
        where: { OR: bases.map((base) => ({ slug: { startsWith: base } })) },
        select: { slug: true },
    });
    return new Set(rows.map((row) => row.slug));
};

const pickFreeSlug = (base: string, taken: Set<string>, reservedSlugs: Set<string>): string => {
    for (let counter = 0; counter < MAX_SLUG_ATTEMPTS; counter += 1) {
        const candidate = counter === 0 ? base : `${base}-${counter + 1}`;
        if (reservedSlugs.has(candidate) || taken.has(candidate)) continue;
        reservedSlugs.add(candidate);
        return candidate;
    }

    throw new BadRequestError("Gagal generate slug FG unik — terlalu banyak duplikasi");
};

/** One free slug per name, in the order of the names. One read; deleted FG count as taken. */
export const generateUniqueFGSlugs = async (
    tx: Prisma.TransactionClient,
    names: string[],
    reservedSlugs: Set<string> = new Set<string>(),
): Promise<string[]> => {
    if (names.length === 0) return [];
    const bases = names.map(toBase);
    const taken = await readTakenSlugs(tx, [...new Set(bases)]);
    return bases.map((base) => pickFreeSlug(base, taken, reservedSlugs));
};

export const generateUniqueFGSlug = async (
    tx: Prisma.TransactionClient,
    name: string,
    reservedSlugs: Set<string> = new Set<string>(),
): Promise<string> => {
    const base = toBase(name);
    const taken = await readTakenSlugs(tx, [base]);
    return pickFreeSlug(base, taken, reservedSlugs);
};
