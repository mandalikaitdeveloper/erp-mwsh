import { mkdtemp, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { SeedFixtures } from "./validate-fixtures.js";

type RenameFile = (source: string, target: string) => Promise<void>;

/** Retain originals and restore the prior fixture generation on publication failure. */
export async function publishSeedFixtures(directory: string, fixtures: SeedFixtures, renameFile: RenameFile = rename): Promise<void> {
    const stagingDirectory = await mkdtemp(join(directory, ".seed-extraction-"));
    const originals = new Set<string>();
    const attempted: string[] = [];
    let retainStaging = false;
    try {
        // Prepare the entire new generation and every original before replacing anything.
        for (const [name, rows] of Object.entries(fixtures)) {
            await Bun.write(join(stagingDirectory, name), `${JSON.stringify(rows, null, 2)}\n`);
            const original = Bun.file(join(directory, name));
            if (await original.exists()) {
                await Bun.write(join(stagingDirectory, `.original-${name}`), await original.arrayBuffer());
                originals.add(name);
            }
        }
        try {
            for (const name of Object.keys(fixtures)) {
                attempted.push(name);
                await renameFile(join(stagingDirectory, name), join(directory, name));
            }
        } catch (publicationError) {
            const recoveryErrors: unknown[] = [];
            for (const name of attempted.reverse()) {
                try {
                    if (originals.has(name)) {
                        await renameFile(join(stagingDirectory, `.original-${name}`), join(directory, name));
                    } else {
                        await rm(join(directory, name), { force: true });
                    }
                } catch (recoveryError) {
                    recoveryErrors.push(recoveryError);
                }
            }
            if (recoveryErrors.length > 0) {
                retainStaging = true;
                throw new AggregateError([publicationError, ...recoveryErrors], `Fixture recovery failed; retained backups at ${stagingDirectory}`);
            }
            throw publicationError;
        }
    } finally {
        if (!retainStaging) await rm(stagingDirectory, { recursive: true, force: true });
    }
}
