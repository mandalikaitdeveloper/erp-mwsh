import { expect, test } from "bun:test";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publishSeedFixtures } from "../../../../prisma/seed-data/publish-fixtures.js";
import { validateSeedFixtures } from "../../../../prisma/seed-data/validate-fixtures.js";

async function fixtures() {
    const names = ["fg.json", "rm.json", "suppliers.json", "supplier-materials.json", "fg-recipes.json", "warehouses.json", "outlets.json", "outlet-warehouses.json", "fg-stocks.json", "rm-stocks.json", "fg-issuances.json", "forecast-growth.json"];
    return validateSeedFixtures(Object.fromEntries(await Promise.all(names.map(async (name) => [name, await Bun.file(new URL(`../../../../prisma/seed-data/${name}`, import.meta.url)).json()]))));
}

test("failed publication restores existing fixtures and removes newly published files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "erp-seed-publication-test-"));
    try {
        await Bun.write(join(directory, "fg.json"), "old-fg\n");
        await Bun.write(join(directory, "suppliers.json"), "old-suppliers\n");
        let calls = 0;
        await expect(publishSeedFixtures(directory, await fixtures(), async (source, target) => {
            calls += 1;
            if (calls === 4) throw new Error("Injected publication failure");
            await rename(source, target);
        })).rejects.toThrow("Injected publication failure");
        expect(await Bun.file(join(directory, "fg.json")).text()).toBe("old-fg\n");
        expect(await Bun.file(join(directory, "suppliers.json")).text()).toBe("old-suppliers\n");
        expect(await Bun.file(join(directory, "rm.json")).exists()).toBe(false);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});

test("successful publication writes the complete validated fixture set", async () => {
    const directory = await mkdtemp(join(tmpdir(), "erp-seed-publication-test-"));
    try {
        const data = await fixtures();
        await publishSeedFixtures(directory, data);
        for (const [name, rows] of Object.entries(data)) expect(await Bun.file(join(directory, name)).json()).toEqual(rows);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
