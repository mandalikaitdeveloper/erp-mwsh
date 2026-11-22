import { describe, expect, test } from "bun:test";
import { RequestStockTransferPolicySchema, ResponseStockTransferPolicySchema } from "./policy.schema.js";

const KEY = "0b0c7f8e-2f1a-4e44-9e3b-6a1f2c3d4e5f";
const NOW = "2026-11-21T04:00:00.000Z";

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
  schema.safeParse(value).success;

const change = { send_approval_enabled: false, receive_approval_enabled: true, reason: "Gudang kecil, satu kepala", expected_revision: 1, idempotency_key: KEY };

describe("approval policy change request (AC39, AC28)", () => {
  test("accepts both switches, a reason, expected_revision, and idempotency_key", () => {
    expect(RequestStockTransferPolicySchema.parse(change)).toEqual(change);
  });

  test("refuses an empty or blank reason (AC39)", () => {
    expect(ok(RequestStockTransferPolicySchema, { ...change, reason: "" })).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, reason: "   " })).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, reason: "x".repeat(501) })).toBe(false);
  });

  test("needs both switches as booleans", () => {
    const { send_approval_enabled: _send, ...withoutSend } = change;
    const { receive_approval_enabled: _receive, ...withoutReceive } = change;
    expect(ok(RequestStockTransferPolicySchema, withoutSend)).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, withoutReceive)).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, send_approval_enabled: "false" })).toBe(false);
  });

  test("needs a positive integer expected_revision and a UUID key", () => {
    expect(ok(RequestStockTransferPolicySchema, { ...change, expected_revision: 0 })).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, expected_revision: 1.5 })).toBe(false);
    const { expected_revision: _revision, ...withoutRevision } = change;
    expect(ok(RequestStockTransferPolicySchema, withoutRevision)).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, idempotency_key: "key" })).toBe(false);
  });

  test("refuses unknown keys such as revision or updated_at", () => {
    expect(ok(RequestStockTransferPolicySchema, { ...change, revision: 9 })).toBe(false);
    expect(ok(RequestStockTransferPolicySchema, { ...change, updated_at: NOW })).toBe(false);
  });
});

describe("approval policy response", () => {
  const history = {
    revision: 2,
    before_send_enabled: true,
    after_send_enabled: false,
    before_receive_enabled: true,
    after_receive_enabled: true,
    reason: "Gudang kecil, satu kepala",
    actor: { id: "u1", email: "admin@example.com" },
    created_at: NOW,
  };
  const policy = { send_approval_enabled: false, receive_approval_enabled: true, revision: 2, updated_at: NOW, history: [history] };

  test("holds the two switches, the revision, and the history", () => {
    const parsed = ResponseStockTransferPolicySchema.parse(policy);
    expect(parsed.revision).toBe(2);
    expect(parsed.updated_at).toBeInstanceOf(Date);
    expect(parsed.history[0]?.actor.email).toBe("admin@example.com");
  });

  test("a first-deploy policy has both switches on and no history (BR21)", () => {
    expect(ok(ResponseStockTransferPolicySchema, {
      send_approval_enabled: true, receive_approval_enabled: true, revision: 1, updated_at: NOW, history: [],
    })).toBe(true);
  });

  test("refuses a policy without history or with a revision below 1", () => {
    const { history: _history, ...withoutHistory } = policy;
    expect(ok(ResponseStockTransferPolicySchema, withoutHistory)).toBe(false);
    expect(ok(ResponseStockTransferPolicySchema, { ...policy, revision: 0 })).toBe(false);
  });
});
