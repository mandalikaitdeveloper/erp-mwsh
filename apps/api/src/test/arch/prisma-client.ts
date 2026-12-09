// A06 (BR34): `new PrismaClient` only in src/config/prisma.ts (two clients: prisma and advisoryLockPrisma).
export interface ScannedFile {
    /** Path relative to `apps/api`. */
    path: string;
    content: string;
}

export const CONFIG_FILE = "src/config/prisma.ts";
export const ALLOWED_CLIENTS = 2;

const CREATION = /\bnew\s+(?:\w+\.)?PrismaClient\b/g;

// Comments and string literals do not create a client.
const stripNonCode = (source: string): string =>
    source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/[^\n]*/g, "")
        .replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');

export const countClientCreations = (source: string): number => [...stripNonCode(source).matchAll(CREATION)].length;

const isTestFile = (path: string): boolean => path.startsWith("src/test/") || /\.(test|spec)\.tsx?$/.test(path);

export function checkPrismaClientCreation(files: ScannedFile[]): { violations: string[] } {
    const violations: string[] = [];
    for (const file of files) {
        if (isTestFile(file.path)) continue;
        const count = countClientCreations(file.content);
        if (file.path === CONFIG_FILE) {
            if (count !== ALLOWED_CLIENTS) {
                violations.push(`[A06] ${CONFIG_FILE} creates ${count} PrismaClient instances; the rule allows ${ALLOWED_CLIENTS} (prisma and advisoryLockPrisma)`);
            }
        } else if (count > 0) {
            violations.push(`[A06] new PrismaClient outside ${CONFIG_FILE}: ${file.path}`);
        }
    }
    return { violations };
}

/** Every non-test source file under `src/`. `src/test/` (with its fixtures) is not scanned. */
export async function scanPrismaClientFiles(): Promise<ScannedFile[]> {
    const files: ScannedFile[] = [];
    for await (const path of new Bun.Glob("src/**/*.{ts,tsx}").scan(".")) {
        if (isTestFile(path)) continue;
        files.push({ path, content: await Bun.file(path).text() });
    }
    return files;
}
