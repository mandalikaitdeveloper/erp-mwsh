import type { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { generateUniqueFGSlug, generateUniqueFGSlugs } from "../../lib/fg-slug.js";

const PREFIX = "fgslug-test";

// T3 (IM21): a new FG item slug is free when no item and no legacy ref (item_legacy_refs.source_slug) holds it.
const cleanup = async (): Promise<void> => {
    await prisma.item.deleteMany({ where: { slug: { startsWith: PREFIX } } });
};

const createFg = (slug: string, deleted = false) =>
    prisma.item.create({
        data: { sku: `${slug}-sku`.toUpperCase(), slug, name: slug, deleted_at: deleted ? new Date() : null },
    });

type Reader = (...args: unknown[]) => unknown;

/** Runs `work` in a transaction and counts its slug reads: raw queries and item or legacy ref finds. */
const withReadCount = async <T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<{ result: T; reads: number }> => {
    let reads = 0;
    const counting = (fn: Reader, self: object): Reader => (...args) => {
        reads += 1;
        return Reflect.apply(fn, self, args);
    };
    const result = await prisma.$transaction(async (tx) => {
        const counted = new Proxy(tx, {
            get(target, property) {
                const value: unknown = Reflect.get(target, property);
                if (property === "$queryRaw") return counting(value as Reader, target);
                if (property !== "item" && property !== "itemLegacyRef") return value;
                return new Proxy(value as object, {
                    get(model, method) {
                        const fn: unknown = Reflect.get(model, method);
                        return method === "findMany" || method === "findFirst" ? counting(fn as Reader, model) : fn;
                    },
                });
            },
        });
        return work(counted);
    });
    return { result, reads };
};

beforeEach(cleanup);
afterEach(cleanup);

describe("generateUniqueFGSlugs on items (IM21)", () => {
    test("a legacy slug of another item and the slug of an RM-only item count as taken", async () => {
        const holder = await prisma.item.create({ data: { sku: "FGSLUG-TEST-HOLDER", slug: `${PREFIX}-holder`, name: "holder" } });
        await prisma.itemLegacyRef.create({ data: { source_id: crypto.randomUUID(), source: "RM", source_slug: `${PREFIX}-iota`, source_code: "X", item_id: holder.id } });
        await prisma.item.create({ data: { sku: "FGSLUG-TEST-RM-ONLY", slug: `${PREFIX}-kappa`, name: "kappa" } });

        const { result, reads } = await withReadCount((tx) => generateUniqueFGSlugs(tx, [`${PREFIX} Iota`, `${PREFIX} Kappa`]));

        expect(result).toEqual([`${PREFIX}-iota-2`, `${PREFIX}-kappa-2`]);
        expect(reads).toBe(1);
    });
});

describe("generateUniqueFGSlugs", () => {
    test("returns N free slugs for N names on one base with one read", async () => {
        const { result, reads } = await withReadCount((tx) =>
            generateUniqueFGSlugs(tx, [`${PREFIX} Alpha`, `${PREFIX} Alpha`, `${PREFIX} Alpha`]),
        );

        expect(result).toEqual([`${PREFIX}-alpha`, `${PREFIX}-alpha-2`, `${PREFIX}-alpha-3`]);
        expect(reads).toBe(1);
    });

    test("reads once for names on different bases", async () => {
        const { reads } = await withReadCount((tx) =>
            generateUniqueFGSlugs(tx, [`${PREFIX} Beta`, `${PREFIX} Beta`, `${PREFIX} Gamma`, `${PREFIX} Gamma`]),
        );

        expect(reads).toBe(1);
    });

    test("skips a taken slug, a deleted FG included", async () => {
        await createFg(`${PREFIX}-delta`);
        await createFg(`${PREFIX}-delta-2`, true);

        const slugs = await prisma.$transaction((tx) => generateUniqueFGSlugs(tx, [`${PREFIX} Delta`, `${PREFIX} Delta`]));

        expect(slugs).toEqual([`${PREFIX}-delta-3`, `${PREFIX}-delta-4`]);
    });

    test("honors a reserved set and adds the picked slugs to it", async () => {
        const reserved = new Set<string>([`${PREFIX}-eps`]);

        const slugs = await prisma.$transaction((tx) => generateUniqueFGSlugs(tx, [`${PREFIX} Eps`], reserved));

        expect(slugs).toEqual([`${PREFIX}-eps-2`]);
        expect(reserved.has(`${PREFIX}-eps-2`)).toBe(true);
    });

    test("keeps the order of the names across different bases", async () => {
        await createFg(`${PREFIX}-zeta`);

        const slugs = await prisma.$transaction((tx) =>
            generateUniqueFGSlugs(tx, [`${PREFIX} Eta`, `${PREFIX} Zeta`, `${PREFIX} Eta`]),
        );

        expect(slugs).toEqual([`${PREFIX}-eta`, `${PREFIX}-zeta-2`, `${PREFIX}-eta-2`]);
    });

    test("returns an empty list for no names, with no read", async () => {
        const { result, reads } = await withReadCount((tx) => generateUniqueFGSlugs(tx, []));

        expect(result).toEqual([]);
        expect(reads).toBe(0);
    });

    test("rejects a name that gives an empty slug", async () => {
        await expect(prisma.$transaction((tx) => generateUniqueFGSlugs(tx, ["!!!"]))).rejects.toMatchObject({ statusCode: 400 });
    });
});

describe("generateUniqueFGSlug", () => {
    test("keeps the single form: first free slug, reserved set honored", async () => {
        await createFg(`${PREFIX}-theta`);
        const reserved = new Set<string>([`${PREFIX}-theta-2`]);

        const slug = await prisma.$transaction((tx) => generateUniqueFGSlug(tx, `${PREFIX} Theta`, reserved));

        expect(slug).toBe(`${PREFIX}-theta-3`);
        expect(reserved.has(`${PREFIX}-theta-3`)).toBe(true);
    });
});
