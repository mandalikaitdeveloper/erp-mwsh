import type { Prisma } from "@prisma/client";
import { BadRequestError } from "../../../../lib/errors.js";
import { normalizeSlug } from "../../../../lib/utils/normalize-slug.js";

const MAX_SLUG_ATTEMPTS = 100;

export const generateUniqueFGSlug = async (
    tx: Prisma.TransactionClient,
    name: string,
    reservedSlugs: Set<string> = new Set<string>(),
): Promise<string> => {
    const base = normalizeSlug(name);
    if (!base) {
        throw new BadRequestError("Nama FG tidak menghasilkan slug yang valid");
    }

    for (let counter = 0; counter < MAX_SLUG_ATTEMPTS; counter += 1) {
        const candidate = counter === 0 ? base : `${base}-${counter + 1}`;
        if (reservedSlugs.has(candidate)) continue;
        const existing = await tx.finishGood.findFirst({
            where: { slug: candidate },
            select: { id: true },
        });
        if (!existing) {
            reservedSlugs.add(candidate);
            return candidate;
        }
    }

    throw new BadRequestError("Gagal generate slug FG unik — terlalu banyak duplikasi");
};
