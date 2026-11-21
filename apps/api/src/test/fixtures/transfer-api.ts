import prisma from "../../config/prisma.js";
import * as rawTransfers from "../../modules/application/warehouse/transfer/transfer.service.js";

// D12: every write on an existing transfer needs expected_version, and the service refuses a missing one (B1-F1).
// The suites below test business rules, so `transfers` fills the current version when a call leaves it out.
// A replay keeps the version of its first call (one version per idempotency key), so the request hash stays equal.
// Use `rawTransfers` to test the missing or the stale version itself.
export { rawTransfers };

type Input = { expected_version?: number; idempotency_key: string };
const versions = new Map<string, Promise<number | null>>();

const currentVersion = (slug: string, key: string): Promise<number | null> => {
    let known = versions.get(key);
    if (!known) {
        known = prisma.stockTransfer.findUnique({ where: { slug }, select: { version: true } }).then((row) => row?.version ?? null);
        versions.set(key, known);
    }
    return known;
};

function withVersion<Args extends unknown[], Result>(run: (...args: Args) => Promise<Result>, inputIndex: number): (...args: Args) => Promise<Result> {
    return async (...args: Args) => {
        const input = args[inputIndex] as Input;
        if (input.expected_version !== undefined) return run(...args);
        const version = await currentVersion(String(args[0]), input.idempotency_key);
        if (version === null) return run(...args);
        const next = [...args];
        next[inputIndex] = { ...input, expected_version: version };
        return run(...(next as Args));
    };
}

export const transfers: typeof rawTransfers = {
    ...rawTransfers,
    submit: withVersion(rawTransfers.submit, 1),
    cancel: withVersion(rawTransfers.cancel, 1),
    prepare: withVersion(rawTransfers.prepare, 1),
    requestSend: withVersion(rawTransfers.requestSend, 1),
    approveSend: withVersion(rawTransfers.approveSend, 1),
    rejectSend: withVersion(rawTransfers.rejectSend, 1),
    send: withVersion(rawTransfers.send, 1),
    approveReceipt: withVersion(rawTransfers.approveReceipt, 2),
    rejectReceipt: withVersion(rawTransfers.rejectReceipt, 2),
    confirmReturn: withVersion(rawTransfers.confirmReturn, 2),
    approveLoss: withVersion(rawTransfers.approveLoss, 2),
    rejectLoss: withVersion(rawTransfers.rejectLoss, 2),
    cancelResolution: withVersion(rawTransfers.cancelResolution, 2),
};
