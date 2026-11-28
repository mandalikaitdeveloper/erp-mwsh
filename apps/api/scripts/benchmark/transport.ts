/**
 * `http` transport of the large-data benchmark (ADR 0020 §6, BR11). The API runs in a child Bun
 * process bound to 127.0.0.1 on a free port; the runner sends `fetch` requests from its own process,
 * so the load generator no longer shares the API event loop. The child stops in `finally` (AB4).
 */
import type { Subprocess } from "bun";
import { requireGuardedTarget, type BenchTarget } from "./guard.js";

export type Transport = "in-process" | "http";
export const TRANSPORTS: readonly Transport[] = ["in-process", "http"];

/** Only the loopback interface: the benchmark API is never reachable from the network (AB3). */
export const CHILD_HOSTNAME = "127.0.0.1";
const READY_TIMEOUT_MS = 30_000;
const STOP_GRACE_MS = 5_000;
const API_DIRECTORY = new URL("../../", import.meta.url).pathname;

export type ApiChild = { baseUrl: string; pid: number; stop: () => Promise<void> };

/** Asks the OS for a free loopback port. */
export function freePort(): number {
    const listener = Bun.listen({ hostname: CHILD_HOSTNAME, port: 0, socket: { data() {} } });
    const { port } = listener;
    listener.stop(true);
    return port;
}

async function waitForHealth(baseUrl: string, child: Subprocess): Promise<void> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (child.exitCode !== null) throw new Error(`The API child exited with code ${child.exitCode} before it was ready`);
        try {
            const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(1_000) });
            if (response.status === 200) return;
        } catch {
            // Not listening yet.
        }
        await Bun.sleep(200);
    }
    throw new Error(`The API child did not answer ${baseUrl}/health within ${READY_TIMEOUT_MS / 1000} s`);
}

async function stopChild(child: Subprocess): Promise<void> {
    if (child.exitCode !== null) return;
    child.kill("SIGTERM");
    const exited = await Promise.race([child.exited.then(() => true), Bun.sleep(STOP_GRACE_MS).then(() => false)]);
    if (!exited) {
        child.kill("SIGKILL");
        await child.exited;
    }
}

/**
 * Starts `bun src/server.ts` against the guarded target. The child gets the runner's environment with
 * the target database, the loopback host, a free port, and `LOG_LEVEL=error`. `extraArgs` go before
 * the script (for example `--cpu-prof-md`).
 */
export async function startApiChild(target: BenchTarget, extraArgs: string[] = []): Promise<ApiChild> {
    requireGuardedTarget(target);
    const port = freePort();
    const child = Bun.spawn(["bun", ...extraArgs, "src/server.ts"], {
        cwd: API_DIRECTORY,
        env: { ...process.env, DATABASE_URL: target.databaseUrl, HOSTNAME: CHILD_HOSTNAME, PORT: String(port), LOG_LEVEL: "error" },
        stdout: "ignore",
        stderr: "inherit",
    });
    const baseUrl = `http://${CHILD_HOSTNAME}:${port}`;
    try {
        await waitForHealth(baseUrl, child);
    } catch (error) {
        await stopChild(child);
        throw error;
    }
    return { baseUrl, pid: child.pid, stop: () => stopChild(child) };
}

/** Runs `work` with an API child and stops the child afterwards, also when `work` throws (AB4). */
export async function withApiChild<T>(target: BenchTarget, work: (child: ApiChild) => Promise<T>, extraArgs: string[] = []): Promise<T> {
    const child = await startApiChild(target, extraArgs);
    try {
        return await work(child);
    } finally {
        await child.stop();
    }
}
