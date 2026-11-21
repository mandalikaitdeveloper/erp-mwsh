import prisma from "../../../../../config/prisma.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { ResponseStockTransferPolicySchema, type RequestStockTransferPolicyDTO, type ResponseStockTransferPolicyDTO } from "./policy.schema.js";
import {
    STOCK_TRANSFER_POLICY_ID, idempotencyConflict, stalePolicy, takeExclusivePolicyLock, toResponseJson,
    type TransferActor, type TransferClient,
} from "../internal/transfer.shared.js";
import { hashRequest } from "../../../../../lib/idempotency.js";

// The two approval switches of the warehouse transfer (BR21, AC27, AC39). Both are on at the first deploy.

const HISTORY_LIMIT = 50;

async function readPolicy(client: TransferClient | typeof prisma): Promise<ResponseStockTransferPolicyDTO> {
    const row = await client.stockTransferApprovalPolicy.findUniqueOrThrow({
        where: { id: STOCK_TRANSFER_POLICY_ID },
        include: { changes: { orderBy: { revision: "desc" }, take: HISTORY_LIMIT } },
    });
    return {
        send_approval_enabled: row.send_approval_enabled,
        receive_approval_enabled: row.receive_approval_enabled,
        revision: row.revision,
        updated_at: row.updated_at,
        history: row.changes.map((change) => ({
            revision: change.revision,
            before_send_enabled: change.before_send_enabled,
            after_send_enabled: change.after_send_enabled,
            before_receive_enabled: change.before_receive_enabled,
            after_receive_enabled: change.after_receive_enabled,
            reason: change.reason,
            actor: { id: change.actor_id, email: change.actor_email },
            created_at: change.created_at,
        })),
    };
}

async function storePolicyResponse(tx: TransferClient, scope: string, key: string, response: ResponseStockTransferPolicyDTO): Promise<void> {
    await tx.stockTransferApprovalPolicyChange.update({
        where: { idempotency_scope_idempotency_key: { idempotency_scope: scope, idempotency_key: key } },
        data: { response: toResponseJson(response) },
    });
}

/** The switches, the revision, and the latest history rows. */
export const getPolicy = async (): Promise<ResponseStockTransferPolicyDTO> => readPolicy(prisma);

/**
 * Changes the switches under the exclusive policy lock. The change row and the policy row commit together.
 * A document that waits for its send approval or receipt approval keeps its stored flag (BR21, AB9).
 */
export const changePolicy = async (input: RequestStockTransferPolicyDTO, actor: TransferActor): Promise<ResponseStockTransferPolicyDTO> => {
    const reason = input.reason.trim();
    if (!reason) throw new ValidationError("Alasan wajib diisi");
    const scope = `policy:${actor.id}`;
    const hash = hashRequest({
        send: input.send_approval_enabled, receive: input.receive_approval_enabled, reason, expected_revision: input.expected_revision,
    });
    return prisma.$transaction(async (tx) => {
        await takeExclusivePolicyLock(tx);
        const replay = await tx.stockTransferApprovalPolicyChange.findUnique({
            where: { idempotency_scope_idempotency_key: { idempotency_scope: scope, idempotency_key: input.idempotency_key } },
            select: { request_hash: true, response: true },
        });
        if (replay) {
            if (replay.request_hash !== hash) throw idempotencyConflict();
            // The first response of the change (S11, F2); a row from before F2 falls back to the current policy.
            const stored = ResponseStockTransferPolicySchema.safeParse(replay.response);
            return { ...(stored.success ? stored.data : await readPolicy(tx)), replayed: true };
        }
        const current = await tx.stockTransferApprovalPolicy.findUniqueOrThrow({ where: { id: STOCK_TRANSFER_POLICY_ID } });
        if (current.revision !== input.expected_revision) throw stalePolicy();
        const updated = await tx.stockTransferApprovalPolicy.updateMany({
            where: { id: STOCK_TRANSFER_POLICY_ID, revision: current.revision },
            data: {
                send_approval_enabled: input.send_approval_enabled,
                receive_approval_enabled: input.receive_approval_enabled,
                revision: { increment: 1 },
            },
        });
        if (updated.count !== 1) throw stalePolicy();
        await tx.stockTransferApprovalPolicyChange.create({
            data: {
                policy_id: STOCK_TRANSFER_POLICY_ID, revision: current.revision + 1,
                before_send_enabled: current.send_approval_enabled, after_send_enabled: input.send_approval_enabled,
                before_receive_enabled: current.receive_approval_enabled, after_receive_enabled: input.receive_approval_enabled,
                actor_id: actor.id, actor_email: actor.email, reason,
                idempotency_scope: scope, idempotency_key: input.idempotency_key, request_hash: hash,
            },
        });
        const response = await readPolicy(tx);
        await storePolicyResponse(tx, scope, input.idempotency_key, response);
        return response;
    }, { maxWait: 10_000, timeout: 30_000 });
};
