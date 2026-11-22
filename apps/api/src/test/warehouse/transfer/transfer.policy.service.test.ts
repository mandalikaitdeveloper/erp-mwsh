import { afterEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { changePolicy, getPolicy } from "../../../modules/application/warehouse/transfer/policy/policy.service.js";
import { ResponseStockTransferPolicySchema, type RequestStockTransferPolicyDTO } from "../../../modules/application/warehouse/transfer/policy/policy.schema.js";
import { takeSharedPolicyLock } from "../../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { resetTransferPolicy } from "../../fixtures/system-warehouse.js";
import { MAKER, OTHER } from "../../fixtures/transfer.js";

afterEach(resetTransferPolicy);

const change = (over: Partial<RequestStockTransferPolicyDTO> = {}): RequestStockTransferPolicyDTO => ({
    send_approval_enabled: false, receive_approval_enabled: true, reason: "Uji coba", expected_revision: 1, idempotency_key: crypto.randomUUID(), ...over,
});

describe("approval policy (BR21, AC39)", () => {
    test("both switches are on at revision 1 with no history", async () => {
        const policy = await getPolicy();
        expect(ResponseStockTransferPolicySchema.safeParse(policy).success).toBe(true);
        expect(policy).toMatchObject({ send_approval_enabled: true, receive_approval_enabled: true, revision: 1, history: [] });
    });

    test("a change stores the new switches, a revision, and a history row with the actor and the reason", async () => {
        const result = await changePolicy(change({ reason: "  Gudang kecil  " }), MAKER);

        expect(result).toMatchObject({ send_approval_enabled: false, receive_approval_enabled: true, revision: 2 });
        expect(result.history).toHaveLength(1);
        expect(result.history[0]).toMatchObject({
            revision: 2, before_send_enabled: true, after_send_enabled: false, before_receive_enabled: true, after_receive_enabled: true,
            reason: "Gudang kecil", actor: { id: MAKER.id, email: MAKER.email },
        });
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(1);
    });

    test("AC39: an empty or blank reason answers 422 and changes nothing", async () => {
        for (const reason of ["", "   "]) {
            await expect(changePolicy(change({ reason }), MAKER)).rejects.toMatchObject({ statusCode: 422 });
        }
        expect(await getPolicy()).toMatchObject({ revision: 1, send_approval_enabled: true });
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(0);
    });

    test("a stale revision answers 409 STOCK_TRANSFER_POLICY_STALE", async () => {
        await changePolicy(change(), MAKER);
        await expect(changePolicy(change({ expected_revision: 1, send_approval_enabled: true }), MAKER))
            .rejects.toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_POLICY_STALE" });
        expect(await getPolicy()).toMatchObject({ revision: 2, send_approval_enabled: false });
    });

    test("history lists the newest revision first", async () => {
        await changePolicy(change(), MAKER);
        await changePolicy(change({ expected_revision: 2, send_approval_enabled: true, receive_approval_enabled: false }), MAKER);
        expect((await getPolicy()).history.map((row) => row.revision)).toEqual([3, 2]);
    });
});

describe("approval policy idempotency matrix (S11, T08)", () => {
    test("a replay returns the first result with replayed true and writes one row", async () => {
        const input = change();
        const first = await changePolicy(input, MAKER);
        const second = await changePolicy(input, MAKER);

        expect(first.replayed).toBeUndefined();
        expect(second).toMatchObject({ replayed: true, revision: 2 });
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(1);
    });

    test("the same key with another payload answers 409 IDEMPOTENCY_CONFLICT", async () => {
        const input = change();
        await changePolicy(input, MAKER);
        await expect(changePolicy({ ...input, reason: "Lain" }, MAKER)).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        await expect(changePolicy({ ...input, receive_approval_enabled: false }, MAKER)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    });

    test("parallel identical calls make one change", async () => {
        const input = change();
        const results = await Promise.all(Array.from({ length: 6 }, () => changePolicy(input, MAKER)));
        expect(results.filter((result) => !result.replayed)).toHaveLength(1);
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(1);
        expect((await getPolicy()).revision).toBe(2);
    });

    test("the key is scoped per actor: another actor with the same key makes its own change", async () => {
        const input = change();
        await changePolicy(input, MAKER);
        const other = await changePolicy({ ...input, expected_revision: 2, send_approval_enabled: true }, OTHER);
        expect(other.replayed).toBeUndefined();
        expect(other.revision).toBe(3);
    });

    test("parallel changes with different keys but one revision: one wins, the rest are stale", async () => {
        const results = await Promise.allSettled(Array.from({ length: 6 }, () => changePolicy(change(), MAKER)));
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
        for (const result of results) if (result.status === "rejected") expect(result.reason).toMatchObject({ statusCode: 409, code: "STOCK_TRANSFER_POLICY_STALE" });
        expect(await prisma.stockTransferApprovalPolicyChange.count()).toBe(1);
    });
});

describe("approval policy lock (flow.md → Lock order level 1, T07)", () => {
    test("a change waits for a holder of the shared policy lock and then commits once", async () => {
        const holder = await holdLock((tx) => takeSharedPolicyLock(tx));
        let outcome: { ok: true; value: unknown } | { ok: false; reason: unknown } | undefined;
        try {
            const pending = changePolicy(change(), MAKER).then((value) => ({ ok: true as const, value }), (reason: unknown) => ({ ok: false as const, reason }));
            await waitForLockWaiters(1);
            expect((await prisma.stockTransferApprovalPolicy.findUniqueOrThrow({ where: { id: 1 } })).revision).toBe(1);
            await holder.release();
            outcome = await pending;
        } finally {
            await holder.release().catch(() => undefined);
        }
        expect(outcome?.ok).toBe(true);
        expect((await getPolicy()).revision).toBe(2);
    });
});

describe("a policy replay returns the first result (F2, S11)", () => {
    test("a replay after a later change still shows the revision and history of its own change", async () => {
        const first = change();
        const one = await changePolicy(first, MAKER);
        await changePolicy(change({ expected_revision: 2, send_approval_enabled: true }), MAKER);

        const replay = await changePolicy(first, MAKER);

        expect(replay).toMatchObject({ replayed: true, revision: one.revision, send_approval_enabled: false });
        expect(replay.history).toHaveLength(1);
        expect((await getPolicy()).revision).toBe(3);
    });
});
