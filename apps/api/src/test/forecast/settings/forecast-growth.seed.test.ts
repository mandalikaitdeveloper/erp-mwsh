import { beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";

const YEARS = [2026, 2027, 2099];
const EXPECTED = [
    { year: 2026, values: [0, 0, 25, -22, 22, -19, 3, -3, -5, 8, -1, 18] },
    { year: 2027, values: [8, 35, -10, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
];

async function runSeed(): Promise<void> {
    const child = Bun.spawn(["bun", "prisma/seed.ts"], {
        cwd: new URL("../../../../", import.meta.url).pathname,
        env: process.env,
        stdout: "pipe",
        stderr: "pipe",
    });
    const [exitCode, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
    ]);
    if (exitCode !== 0) throw new Error(`Seed failed (${exitCode}): ${stdout}\n${stderr}`);
}

beforeEach(async () => {
    await prisma.forecastPercentage.deleteMany({ where: { year: { in: YEARS } } });
});

describe("monthly Growth seed", () => {
    test("stores the source's 24 months as percentage points, retaining negatives and explicit zeros", async () => {
        await runSeed();
        const rows = await prisma.forecastPercentage.findMany({
            where: { year: { in: [2026, 2027] } },
            orderBy: [{ year: "asc" }, { month: "asc" }],
        });
        expect(rows.map((row) => ({ year: row.year, month: row.month, value: Number(row.value) })))
            .toEqual(EXPECTED.flatMap(({ year, values }) => values.map((value, index) => ({
                year, month: index + 1, value,
            }))));
    }, 60_000);

    test("replaces seeded periods without duplicate rows or changing unrelated years", async () => {
        const existing = await prisma.forecastPercentage.create({
            data: { year: 2026, month: 3, value: 999, updated_by: "growth-test@local" },
        });
        const unrelated = await prisma.forecastPercentage.create({
            data: { year: 2099, month: 1, value: 12, updated_by: "growth-test@local" },
        });
        await runSeed();
        await runSeed();
        expect(await prisma.forecastPercentage.count({ where: { year: { in: [2026, 2027] } } })).toBe(24);
        const corrected = await prisma.forecastPercentage.findUniqueOrThrow({ where: { id: existing.id } });
        expect(Number(corrected.value)).toBe(25);
        expect(corrected.updated_by).toBe("system@flamboyan.local");
        expect(await prisma.forecastPercentage.findUniqueOrThrow({ where: { id: unrelated.id } })).toEqual(unrelated);
    }, 60_000);
});
