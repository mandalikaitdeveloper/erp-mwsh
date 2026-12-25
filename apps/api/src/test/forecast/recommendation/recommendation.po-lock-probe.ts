import { Client } from "pg";

// Held-lock probe of the PO lock order (recommendation approval T32, N16, N18, SD6, P2-R9-F1, P2-R26-F1, P2-R27-F1).
// A holder connection takes the supplier row `FOR SHARE`. A writer starts and must wait for that row. A writer that takes the
// PO row before the supplier row holds the PO row while it waits, so a third connection fails `FOR UPDATE NOWAIT` on the PO row
// (55P03). A writer that takes the supplier row first holds no PO row, so the probe succeeds. Every connection is its own session.

export type ProbeResult = { ok: true } | { ok: false; code: string | undefined };

const connect = async (): Promise<Client> => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  return client;
};

/** Waits until a session waits for a lock that `holderPid` holds, and its pg_locks row shows a lock that is not granted. */
async function waitForWriterOnHolder(observer: Client, holderPid: number): Promise<number> {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const { rows } = await observer.query<{ pid: number }>(
      `SELECT blocked.pid FROM pg_stat_activity blocked
       WHERE $1 = ANY(pg_blocking_pids(blocked.pid))
         AND EXISTS (SELECT 1 FROM pg_locks lock WHERE lock.pid = blocked.pid AND NOT lock.granted)`,
      [holderPid],
    );
    if (rows[0]) return rows[0].pid;
    await Bun.sleep(25);
  }
  throw new Error("the writer never waited on the supplier row");
}

/** `FOR UPDATE NOWAIT` on the PO row from a third session. */
async function probePurchaseOrderRow(observer: Client, poId: string): Promise<ProbeResult> {
  await observer.query("BEGIN");
  try {
    await observer.query("SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE NOWAIT", [poId]);
    return { ok: true };
  } catch (error) {
    return { ok: false, code: (error as { code?: string }).code };
  } finally {
    await observer.query("ROLLBACK");
  }
}

export type SupplierShareRun<T> = {
  /** The writer's outcome (a value, or the error it threw), read after the holder released. */
  settled: { ok: true; value: T } | { ok: false; error: unknown };
  /** The NOWAIT probe on the PO row, taken while the writer waited on the supplier row. */
  probe: ProbeResult;
  /** What `during` returned: it runs after the probe and before the holder releases. */
  during: unknown;
};

/**
 * Holds the supplier row `FOR SHARE`, starts `writer`, waits until it waits on the holder, probes the PO row, runs `during`, then
 * releases the holder and settles the writer. The writer starts with `.then()` before the wait (L042).
 */
export async function withSupplierShareHeld<T>(
  target: { supplierId: number; poId: string },
  writer: () => Promise<T>,
  during: () => Promise<unknown> = async () => undefined,
): Promise<SupplierShareRun<T>> {
  const holder = await connect();
  const observer = await connect();
  try {
    await holder.query("BEGIN");
    await holder.query("SELECT id FROM suppliers WHERE id = $1 FOR SHARE", [target.supplierId]);
    const holderPid = (await holder.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
    const running = writer().then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
    try {
      await waitForWriterOnHolder(observer, holderPid);
    } catch (error) {
      await holder.query("COMMIT");
      await running;
      throw error;
    }
    const probe = await probePurchaseOrderRow(observer, target.poId);
    // A `during` step that waits on the writer (the wrong lock order) would wait for the holder too: it answers "WAITED" after 4 s and
    // the holder then releases, so the test fails on an assertion, not on a hook timeout.
    const duringRun = during().catch((error: unknown) => error);
    const duringResult = await Promise.race([duringRun, Bun.sleep(4000).then(() => "WAITED")]);
    await holder.query("COMMIT");
    await duringRun;
    return { settled: await running, probe, during: duringResult };
  } finally {
    await holder.end();
    await observer.end();
  }
}
