import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { insertRow } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// PU2 T9 (BR12, BR15, BR16, BR18, BR21; D11, D13, D14): the constraints of 20261231060100_po_flexibility_core run on the real
// migrated tables of the test database. Each case writes inside one transaction that rolls back, so no row stays. The scratch rows
// skip the parents (PO, line, WO, sign-off): foreign keys and triggers are off only while the transaction runs. Every CHECK and
// every unique index stays on. A refusal is asserted by its constraint name (L641), never by the message text.
const SIGN_OFF_A = "po-flex-sign-off-a";
const SIGN_OFF_B = "po-flex-sign-off-b";

let client: Client;
let priority = "";

const uuid = (): string => randomUUID();

async function allocation(over: Record<string, unknown>): Promise<void> {
    await insertRow(client, "po_work_order_allocations", {
        id: uuid(), allocated_qty: 5, cancelled_qty: 0, created_by: "poflex@test.local", ...over,
    });
}

/** An allocation with the APPROVER pair (BR12): the sign-off and the Priority are both set. */
const recommendationAllocation = (workOrderId: number, lineId: string, signOff: string): Promise<void> =>
    allocation({ work_order_id: workOrderId, po_item_id: lineId, recommendation_sign_off_id: signOff, work_order_priority: priority });

async function change(over: Record<string, unknown>): Promise<void> {
    await insertRow(client, "purchase_order_changes", { id: uuid(), po_id: uuid(), before: "{}", after: "{}", created_by: "poflex@test.local", ...over });
}

async function unitEvent(over: Record<string, unknown>): Promise<void> {
    // scope DISCONTINUE needs no planning group and no projection (recommendation_unit_events_scope_shape_check).
    await insertRow(client, "recommendation_unit_events", { id: uuid(), scope: "DISCONTINUE", month: 1, year: 2027, actor_email: "poflex@test.local", ...over });
}

const actionRequest = (over: Record<string, unknown>): Promise<void> =>
    insertRow(client, "purchase_order_action_requests", { id: uuid(), idempotency_scope: "merge:actor-1", idempotency_key: uuid(), request_hash: "a".repeat(64), ...over });

beforeAll(async () => {
    client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query<{ label: string }>(`SELECT (enum_range(NULL::"RMWorkOrderPriority"))[1]::text AS label`);
    priority = rows[0]?.label ?? "";
});
afterAll(async () => {
    await client.end();
});
beforeEach(async () => {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
});
afterEach(async () => {
    await client.query("ROLLBACK");
});

/** Runs the writer and returns the constraint that refused it, or null when the row was inserted. */
async function refusedBy(write: () => Promise<void>): Promise<string | null> {
    await client.query("SAVEPOINT po_flex_probe");
    try {
        await write();
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT po_flex_probe");
        return (error as { constraint?: string }).constraint ?? `no-constraint: ${(error as Error).message}`;
    }
    await client.query("RELEASE SAVEPOINT po_flex_probe");
    return null;
}

describe("PU2 allocation key swap (BR12)", () => {
    test("one WO with one sign-off on two lines inserts: the old (work_order_id, sign-off) key is gone", async () => {
        await recommendationAllocation(910001, uuid(), SIGN_OFF_A);
        expect(await refusedBy(() => recommendationAllocation(910001, uuid(), SIGN_OFF_A))).toBeNull();
        const { rows } = await client.query(`SELECT 1 FROM po_work_order_allocations WHERE work_order_id = 910001`);
        expect(rows).toHaveLength(2);
    });

    test("a second Recommendation allocation on one line fails po_work_order_allocations_line_recommendation_key", async () => {
        const line = uuid();
        await recommendationAllocation(910001, line, SIGN_OFF_A);
        expect(await refusedBy(() => recommendationAllocation(910002, line, SIGN_OFF_B))).toBe("po_work_order_allocations_line_recommendation_key");
    });

    test("a legacy allocation (sign-off null) beside a Recommendation allocation on one line inserts: the service rule guards it", async () => {
        const line = uuid();
        await recommendationAllocation(910001, line, SIGN_OFF_A);
        expect(await refusedBy(() => allocation({ work_order_id: 910002, po_item_id: line }))).toBeNull();
    });

    test("two legacy allocations on one line still insert (different WOs)", async () => {
        const line = uuid();
        await allocation({ work_order_id: 910001, po_item_id: line });
        expect(await refusedBy(() => allocation({ work_order_id: 910002, po_item_id: line }))).toBeNull();
    });
});

describe("PU2 history rows (BR15, BR21)", () => {
    test("a SUPPLIER_CHANGED row with a po_item_id fails purchase_order_changes_draft_row_check", async () => {
        expect(await refusedBy(() => change({ type: "SUPPLIER_CHANGED", po_item_id: uuid(), reason: "Ganti pemasok" }))).toBe("purchase_order_changes_draft_row_check");
    });

    test("DRAFT_MERGED and DRAFT_SPLIT rows with a po_item_id fail purchase_order_changes_draft_row_check", async () => {
        expect(await refusedBy(() => change({ type: "DRAFT_MERGED", po_item_id: uuid() }))).toBe("purchase_order_changes_draft_row_check");
        expect(await refusedBy(() => change({ type: "DRAFT_SPLIT", po_item_id: uuid() }))).toBe("purchase_order_changes_draft_row_check");
    });

    for (const reason of [null, "", "   "]) {
        test(`a SUPPLIER_CHANGED row with reason ${JSON.stringify(reason)} fails purchase_order_changes_supplier_note_check`, async () => {
            expect(await refusedBy(() => change({ type: "SUPPLIER_CHANGED", reason }))).toBe("purchase_order_changes_supplier_note_check");
        });
    }

    test("a SUPPLIER_CHANGED row with a note of 501 characters fails: the column holds 500", async () => {
        const failure = await refusedBy(() => change({ type: "SUPPLIER_CHANGED", reason: "x".repeat(501) }));
        expect(failure).toContain("value too long for type character varying(500)");
    });

    test("a SUPPLIER_CHANGED row with a note of 1 to 500 characters inserts", async () => {
        expect(await refusedBy(() => change({ type: "SUPPLIER_CHANGED", reason: "x" }))).toBeNull();
        expect(await refusedBy(() => change({ type: "SUPPLIER_CHANGED", reason: "x".repeat(500) }))).toBeNull();
    });

    test("DRAFT_MERGED and DRAFT_SPLIT rows with reason null insert", async () => {
        expect(await refusedBy(() => change({ type: "DRAFT_MERGED", reason: null }))).toBeNull();
        expect(await refusedBy(() => change({ type: "DRAFT_SPLIT", reason: null }))).toBeNull();
    });

    test("every old change type still inserts", async () => {
        const oldTypes = ["SUBMITTED", "APPROVED", "CORRECTION_REQUESTED", "ORDERED", "AMENDED", "REMAINDER_CANCELLED", "PAYMENT_TERMS_AMENDED",
            "PAYMENT_TERM_PAID", "PAYMENT_TERM_UNPAID", "PAYMENT_TERM_DOCUMENT_ADDED", "PAYMENT_TERM_DOCUMENT_REMOVED", "PAYMENT_RECORDED",
            "PAYMENT_CANCELLED", "DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"];
        for (const type of oldTypes) expect([type, await refusedBy(() => change({ type, reason: "catatan" }))]).toEqual([type, null]);
    });
});

describe("PU2 unit events (BR16)", () => {
    const NEW_TYPES = ["DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT"];
    const poFields = { po_slug: "po-flex-slug", supplier_name: "Pemasok A", sign_off_id: SIGN_OFF_A };

    for (const type of NEW_TYPES) {
        test(`${type} with the PO copy and the APPROVER row inserts`, async () => {
            expect(await refusedBy(() => unitEvent({ event_type: type, ...poFields }))).toBeNull();
        });

        test(`${type} without po_slug, supplier_name, or sign_off_id, or with a work_order_id, fails recommendation_unit_events_po_event_check`, async () => {
            for (const omit of ["po_slug", "supplier_name", "sign_off_id"] as const) {
                const fields = { ...poFields, [omit]: null };
                expect([omit, await refusedBy(() => unitEvent({ event_type: type, ...fields }))]).toEqual([omit, "recommendation_unit_events_po_event_check"]);
            }
            expect(await refusedBy(() => unitEvent({ event_type: type, ...poFields, work_order_id: 910001 }))).toBe("recommendation_unit_events_po_event_check");
        });
    }

    test("every old event type still inserts", async () => {
        for (const type of ["DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED"]) {
            expect([type, await refusedBy(() => unitEvent({ event_type: type, ...poFields }))]).toEqual([type, null]);
        }
        for (const type of ["WO_MOVED_OUT", "WO_MOVED_IN"]) {
            expect([type, await refusedBy(() => unitEvent({ event_type: type, work_order_id: 910001 }))]).toEqual([type, null]);
        }
    });
});

describe("PU2 action request table (BR18)", () => {
    test("a row with response null inserts", async () => {
        expect(await refusedBy(() => actionRequest({ response: null }))).toBeNull();
    });

    test("a second row with the same scope and key fails the unique index", async () => {
        const key = uuid();
        await actionRequest({ idempotency_key: key });
        expect(await refusedBy(() => actionRequest({ idempotency_key: key, request_hash: "b".repeat(64) })))
            .toBe("purchase_order_action_requests_idempotency_scope_idempotenc_key");
    });

    test("the same key under another scope inserts (the key is per actor and action)", async () => {
        const key = uuid();
        await actionRequest({ idempotency_key: key, idempotency_scope: "merge:actor-1" });
        expect(await refusedBy(() => actionRequest({ idempotency_key: key, idempotency_scope: "merge:actor-2" }))).toBeNull();
    });

    test("a 63-character request_hash fails purchase_order_action_requests_hash_check", async () => {
        expect(await refusedBy(() => actionRequest({ request_hash: "a".repeat(63) }))).toBe("purchase_order_action_requests_hash_check");
    });

    test("an uppercase request_hash fails purchase_order_action_requests_hash_check", async () => {
        expect(await refusedBy(() => actionRequest({ request_hash: "A".repeat(64) }))).toBe("purchase_order_action_requests_hash_check");
    });
});
