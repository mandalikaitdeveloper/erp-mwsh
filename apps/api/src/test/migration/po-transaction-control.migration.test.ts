import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { env } from "../../config/env.js";
import { insertRow } from "./qc-migration-replay.js";

// bun run --cwd apps/api test:migration
// PU3 T9 (BR4, BR19, BR21, BR26; D11, D13, T04, T11): the constraints of the migrations
// 20261231070000_po_transaction_control_enum_values and 20261231070100_po_transaction_control_core, on the real test database.
// The whole file runs in one transaction that always rolls back, so the test database keeps no row. Each refusal runs in its own
// savepoint (L480) and each case asserts the SQLSTATE and the constraint name (L641).
// Parent rows (PO, supplier, work order, sign-off) are written with foreign keys off; the series guard cases switch them on again.
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
const HASH = "a".repeat(64);

type Refusal = { code?: string; message: string; constraint?: string };

let client: Client;
let counter = 0;
const next = (): number => ++counter;
const uniq = (prefix: string): string => `${prefix}-${randomUUID()}`;

/** Runs `action` in a savepoint. Returns the refusal of the database, or null when the statement passed (the savepoint is released). */
async function attempt(action: () => Promise<unknown>): Promise<Refusal | null> {
    await client.query("SAVEPOINT attempt_probe");
    try {
        await action();
    } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT attempt_probe");
        const failure = error as Refusal;
        return { message: failure.message, ...(failure.code !== undefined && { code: failure.code }), ...(failure.constraint !== undefined && { constraint: failure.constraint }) };
    }
    await client.query("RELEASE SAVEPOINT attempt_probe");
    return null;
}

async function expectRefused(action: () => Promise<unknown>, code: string, constraint: string): Promise<void> {
    const refused = await attempt(action);

    expect(refused?.constraint).toBe(constraint);
    expect(refused?.code).toBe(code);
}

async function withoutForeignKeys<T>(work: () => Promise<T>): Promise<T> {
    await client.query("SET LOCAL session_replication_role = replica");
    const result = await work();
    // After a refusal the transaction is aborted; the caller's ROLLBACK TO SAVEPOINT undoes this SET LOCAL.
    await client.query("SET LOCAL session_replication_role = origin");
    return result;
}

async function newPo(over: Record<string, unknown> = {}): Promise<string> {
    const id = randomUUID();
    await withoutForeignKeys(() => insertRow(client, "purchase_orders", { id, slug: uniq("pu3-po"), supplier_id: 1, exchange_rate: 1, ...over }));
    return id;
}

const documentRow = (po: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: randomUUID(),
    slug: uniq("pu3-doc"),
    po_id: po,
    source: "APPROVE",
    file_key: uniq("pu3/file"),
    original_name: "signed.pdf",
    mime_type: "application/pdf",
    size_bytes: 1000,
    sha256: HASH,
    uploaded_by: "pu3@test.local",
    ...over,
});

const revisionRow = (po: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
    id: randomUUID(),
    slug: uniq("pu3-rev"),
    po_id: po,
    type: "AMEND",
    status: "PENDING",
    needs_approval: true,
    reason: "reason",
    request: "{}",
    po_version_at_request: 1,
    requested_by: "pu3@test.local",
    ...over,
});

const insertDocument = (po: string, over: Record<string, unknown> = {}): Promise<void> =>
    withoutForeignKeys(() => insertRow(client, "purchase_order_signed_documents", documentRow(po, over)));
const insertRevision = (po: string, over: Record<string, unknown> = {}): Promise<void> =>
    withoutForeignKeys(() => insertRow(client, "purchase_order_revisions", revisionRow(po, over)));

const APPLIED = { status: "APPLIED", revision_no: 1, decided_by: "pu3@test.local", decided_at: "2026-12-29T00:00:00Z", before_snapshot: "{}", after_snapshot: "{}" };

const OLD_CHANGE_TYPES = [
    "SUBMITTED", "APPROVED", "CORRECTION_REQUESTED", "ORDERED", "AMENDED", "REMAINDER_CANCELLED", "PAYMENT_TERMS_AMENDED", "PAYMENT_TERM_PAID",
    "PAYMENT_TERM_UNPAID", "PAYMENT_TERM_DOCUMENT_ADDED", "PAYMENT_TERM_DOCUMENT_REMOVED", "PAYMENT_RECORDED", "PAYMENT_CANCELLED",
    "DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED",
];
const PU2_CHANGE_TYPES = ["SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT"];
const NEW_CHANGE_TYPES = ["REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED", "WORK_ORDERS_RETURNED", "DRAFT_ADJUSTED"];
const OLD_EVENT_TYPES = ["DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED"];
const MOVE_EVENT_TYPES = ["WO_MOVED_OUT", "WO_MOVED_IN"];
const PU2_EVENT_TYPES = ["DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT"];
const NEW_EVENT_TYPES = ["DRAFT_PO_WO_RETURNED", "DRAFT_PO_ADJUSTED"];

const insertChange = (po: string, type: string, over: Record<string, unknown> = {}): Promise<void> =>
    withoutForeignKeys(() => insertRow(client, "purchase_order_changes", { id: randomUUID(), po_id: po, type, before: "{}", after: "{}", created_by: "pu3@test.local", ...over }));

const PO_EVENT = { po_slug: "pu3-po", po_number: "POL20261201001", supplier_name: "Supplier", sign_off_id: "pu3-sign-off" };
const insertEvent = (type: string, over: Record<string, unknown> = {}): Promise<void> =>
    withoutForeignKeys(() => insertRow(client, "recommendation_unit_events", { id: randomUUID(), event_type: type, scope: "DISCONTINUE", month: 12, year: 2026, actor_email: "pu3@test.local", ...over }));

beforeAll(async () => {
    if (!new URL(env.DATABASE_URL).pathname.includes("_test")) throw new Error("the PO transaction control migration test needs a _test database");
    client = new Client({ connectionString: env.DATABASE_URL });
    await client.connect();
    await client.query("BEGIN");
});

// One savepoint per test: a failed setup statement aborts only its own test, and no row of one test reaches the next.
beforeEach(async () => {
    await client.query("SAVEPOINT test_case");
});

afterEach(async () => {
    await client.query("ROLLBACK TO SAVEPOINT test_case");
    await client.query("RELEASE SAVEPOINT test_case");
});

afterAll(async () => {
    try {
        await client?.query("ROLLBACK");
    } finally {
        await client?.end();
    }
});

describe("purchase_order_signed_documents (BR4)", () => {
    test("accepts one active document and many inactive documents of one PO", async () => {
        const po = await newPo();

        await insertDocument(po);
        await insertDocument(po, { is_active: false, deactivated_at: "2026-12-29T00:00:00Z" });
        await insertDocument(po, { is_active: false, deactivated_at: "2026-12-29T00:00:00Z" });
    });

    test("refuses a second active document of one PO", async () => {
        const po = await newPo();
        await insertDocument(po);

        await expectRefused(() => insertDocument(po), UNIQUE_VIOLATION, "purchase_order_signed_documents_active_key");
    });

    test.each([[0], [52_428_801]])("refuses size_bytes %d", async (size) => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { size_bytes: size }), CHECK_VIOLATION, "purchase_order_signed_documents_size_check");
    });

    test.each([[1], [52_428_800]])("accepts size_bytes %d", async (size) => {
        const po = await newPo();

        await insertDocument(po, { size_bytes: size });
    });

    test("refuses image/webp", async () => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { mime_type: "image/webp" }), CHECK_VIOLATION, "purchase_order_signed_documents_mime_check");
    });

    test.each([["a".repeat(63)], ["A".repeat(64)]])("refuses the hash %s", async (hash) => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { sha256: hash }), CHECK_VIOLATION, "purchase_order_signed_documents_sha_check");
    });

    test("refuses is_active true with deactivated_at set", async () => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { is_active: true, deactivated_at: "2026-12-29T00:00:00Z" }), CHECK_VIOLATION, "purchase_order_signed_documents_active_check");
    });

    test("refuses is_active false without deactivated_at", async () => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { is_active: false }), CHECK_VIOLATION, "purchase_order_signed_documents_active_check");
    });

    test("refuses source REVISION without revision_id", async () => {
        const po = await newPo();

        await expectRefused(() => insertDocument(po, { source: "REVISION" }), CHECK_VIOLATION, "purchase_order_signed_documents_revision_check");
    });

    test("refuses source APPROVE with a revision_id", async () => {
        const po = await newPo();
        const revision = randomUUID();
        await insertRevision(po, { id: revision });

        await expectRefused(() => insertDocument(po, { source: "APPROVE", revision_id: revision }), CHECK_VIOLATION, "purchase_order_signed_documents_revision_check");
    });

    test("accepts source REVISION with a revision_id", async () => {
        const po = await newPo();
        const revision = randomUUID();
        await insertRevision(po, { id: revision });

        await insertDocument(po, { source: "REVISION", revision_id: revision });
    });
});

describe("purchase_order_revisions (BR19, BR21)", () => {
    test("accepts one PENDING and many closed revisions of one PO", async () => {
        const po = await newPo();

        await insertRevision(po);
        await insertRevision(po, { ...APPLIED, revision_no: 1 });
        await insertRevision(po, { ...APPLIED, revision_no: 2 });
        await insertRevision(po, { status: "WITHDRAWN", decided_by: "pu3@test.local", decided_at: "2026-12-29T00:00:00Z", close_reason: "withdrawn" });
    });

    test("refuses a second PENDING revision of one PO", async () => {
        const po = await newPo();
        await insertRevision(po);

        await expectRefused(() => insertRevision(po), UNIQUE_VIOLATION, "purchase_order_revisions_pending_key");
    });

    test("refuses an APPLIED revision without revision_no", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { ...APPLIED, revision_no: null }), CHECK_VIOLATION, "purchase_order_revisions_number_check");
    });

    test("refuses a PENDING revision with a revision_no", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { revision_no: 1 }), CHECK_VIOLATION, "purchase_order_revisions_number_check");
    });

    test("refuses the same revision_no twice on one PO", async () => {
        const po = await newPo();
        await insertRevision(po, APPLIED);

        await expectRefused(() => insertRevision(po, APPLIED), UNIQUE_VIOLATION, "purchase_order_revisions_po_id_revision_no_key");
    });

    test.each([[""], ["   "]])("refuses a RETURNED revision with the close_reason %p", async (closeReason) => {
        const po = await newPo();

        await expectRefused(
            () => insertRevision(po, { status: "RETURNED", decided_by: "pu3@test.local", decided_at: "2026-12-29T00:00:00Z", close_reason: closeReason }),
            CHECK_VIOLATION,
            "purchase_order_revisions_close_check",
        );
    });

    test("accepts a RETURNED revision with a reason", async () => {
        const po = await newPo();

        await insertRevision(po, { status: "RETURNED", decided_by: "pu3@test.local", decided_at: "2026-12-29T00:00:00Z", close_reason: "wrong price" });
    });

    test("refuses a child_po_id on an AMEND", async () => {
        const po = await newPo();
        const child = await newPo();

        await expectRefused(() => insertRevision(po, { ...APPLIED, type: "AMEND", child_po_id: child }), CHECK_VIOLATION, "purchase_order_revisions_child_check");
    });

    test("accepts a child_po_id on an APPLIED SPLIT", async () => {
        const po = await newPo();
        const child = await newPo();

        await insertRevision(po, { ...APPLIED, type: "SPLIT", child_po_id: child });
    });

    test("refuses a SPLIT with needs_approval false", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { type: "SPLIT", needs_approval: false }), CHECK_VIOLATION, "purchase_order_revisions_approval_check");
    });

    test("accepts an AMEND with needs_approval false", async () => {
        const po = await newPo();

        await insertRevision(po, { ...APPLIED, type: "AMEND", needs_approval: false });
    });
});

const CLOSED = { decided_by: "pu3@test.local", decided_at: "2026-12-29T00:00:00Z" };

describe("purchase_order_revisions_decision_check (BR19, D13)", () => {
    test("refuses a PENDING revision with decided_at and decided_by", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, CLOSED), CHECK_VIOLATION, "purchase_order_revisions_decision_check");
    });

    test("refuses a RETURNED revision without decided_at and decided_by", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { status: "RETURNED", close_reason: "wrong price" }), CHECK_VIOLATION, "purchase_order_revisions_decision_check");
    });

    test("refuses a RETURNED revision with decided_at but no decided_by", async () => {
        const po = await newPo();

        await expectRefused(
            () => insertRevision(po, { status: "RETURNED", close_reason: "wrong price", decided_at: CLOSED.decided_at }),
            CHECK_VIOLATION,
            "purchase_order_revisions_decision_check",
        );
    });

    test("accepts a PENDING revision without a decision and a RETURNED revision with both fields", async () => {
        const po = await newPo();

        await insertRevision(po);
        await insertRevision(po, { status: "RETURNED", close_reason: "wrong price", ...CLOSED });
    });
});

describe("purchase_order_revisions_snapshot_check (BR19, D13)", () => {
    test("refuses an APPLIED revision without before_snapshot", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { ...APPLIED, before_snapshot: null }), CHECK_VIOLATION, "purchase_order_revisions_snapshot_check");
    });

    test("refuses an APPLIED revision without after_snapshot", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { ...APPLIED, after_snapshot: null }), CHECK_VIOLATION, "purchase_order_revisions_snapshot_check");
    });

    test("refuses a PENDING revision with a snapshot", async () => {
        const po = await newPo();

        await expectRefused(() => insertRevision(po, { after_snapshot: "{}" }), CHECK_VIOLATION, "purchase_order_revisions_snapshot_check");
    });

    test("accepts an APPLIED revision with both snapshots and a PENDING revision with none", async () => {
        const po = await newPo();

        await insertRevision(po, APPLIED);
        await insertRevision(po);
    });
});

describe("the foreign keys of 20261231070100 (D13)", () => {
    // These cases keep the foreign keys on. The parent rows they need are written with the keys off first.
    const FOREIGN_KEY_VIOLATION = "23503";
    const missingId = (): string => randomUUID();

    async function realSupplierId(): Promise<number> {
        const code = uniq("S").slice(0, 15);
        await insertRow(client, "suppliers", { code, slug: uniq("pu3-sup"), name: "PU3 supplier" });
        return (await client.query<{ id: number }>("SELECT id FROM suppliers WHERE code = $1", [code])).rows[0]!.id;
    }

    test("purchase_orders.split_from_po_id refuses an unknown PO", async () => {
        const supplierId = await realSupplierId();

        await expectRefused(
            () => insertRow(client, "purchase_orders", { id: randomUUID(), slug: uniq("pu3-po"), supplier_id: supplierId, exchange_rate: 1, split_from_po_id: missingId() }),
            FOREIGN_KEY_VIOLATION,
            "purchase_orders_split_from_po_id_fkey",
        );
    });

    test("purchase_order_signed_documents.po_id refuses an unknown PO", async () => {
        await expectRefused(() => insertRow(client, "purchase_order_signed_documents", documentRow(missingId())), FOREIGN_KEY_VIOLATION, "purchase_order_signed_documents_po_id_fkey");
    });

    test("purchase_order_signed_documents.revision_id refuses an unknown revision", async () => {
        const po = await newPo();

        await expectRefused(
            () => insertRow(client, "purchase_order_signed_documents", documentRow(po, { source: "REVISION", revision_id: missingId() })),
            FOREIGN_KEY_VIOLATION,
            "purchase_order_signed_documents_revision_id_fkey",
        );
    });

    test("purchase_order_revisions.po_id refuses an unknown PO", async () => {
        await expectRefused(() => insertRow(client, "purchase_order_revisions", revisionRow(missingId())), FOREIGN_KEY_VIOLATION, "purchase_order_revisions_po_id_fkey");
    });

    test("purchase_order_revisions.child_po_id refuses an unknown PO", async () => {
        const po = await newPo();

        await expectRefused(
            () => insertRow(client, "purchase_order_revisions", revisionRow(po, { ...APPLIED, type: "SPLIT", child_po_id: missingId() })),
            FOREIGN_KEY_VIOLATION,
            "purchase_order_revisions_child_po_id_fkey",
        );
    });
});

describe("purchase_orders (BR26)", () => {
    test("refuses revision_no -1", async () => {
        await expectRefused(() => newPo({ revision_no: -1 }), CHECK_VIOLATION, "purchase_orders_revision_no_check");
    });

    test("refuses split_suffix AB (the column holds one character, so the pair CHECK or the type refuses it)", async () => {
        const refused = await attempt(async () => {
            await newPo({ split_base_number: "POL20261201001", split_suffix: "AB" });
        });

        expect(refused?.code).toBe("22001");
    });

    test.each([["a"], ["1"]])("refuses split_suffix %p", async (suffix) => {
        await expectRefused(() => newPo({ split_base_number: "POL20261201001", split_suffix: suffix }), CHECK_VIOLATION, "purchase_orders_split_pair_check");
    });

    test("refuses a suffix without a base number", async () => {
        await expectRefused(() => newPo({ split_suffix: "A" }), CHECK_VIOLATION, "purchase_orders_split_pair_check");
    });

    test("refuses a base number without a suffix", async () => {
        await expectRefused(() => newPo({ split_base_number: "POL20261201002" }), CHECK_VIOLATION, "purchase_orders_split_pair_check");
    });

    test("refuses two POs with one base number and one letter", async () => {
        await newPo({ split_base_number: "POL20261201003", split_suffix: "A" });

        await expectRefused(
            () => newPo({ split_base_number: "POL20261201003", split_suffix: "A" }),
            UNIQUE_VIOLATION,
            "purchase_orders_split_base_number_split_suffix_key",
        );
    });

    test("accepts the letters A and B of one base number", async () => {
        await newPo({ split_base_number: "POL20261201004", split_suffix: "A" });
        await newPo({ split_base_number: "POL20261201004", split_suffix: "B" });
    });
});

describe("the series guard of purchase_order_numbers (N1, BR26)", () => {
    const registry = async (po: string, number: string): Promise<void> => {
        // Foreign keys stay on here: the guard locks the owner PO row, which exists.
        await insertRow(client, "purchase_order_numbers", { po_number: number, po_id: po, current_po_id: po, assigned_by: "pu3@test.local", assigned_at: "2026-12-29T00:00:00Z" });
    };

    test("accepts <base>-B for a PO of the same split family and refuses <base> of another PO of the series", async () => {
        const base = "POL20261205001";
        const a = await newPo({ po_number: `${base}-A`, split_base_number: base, split_suffix: "A" });
        const b = await newPo({ po_number: `${base}-B`, split_base_number: base, split_suffix: "B" });
        const other = await newPo({ po_number: uniq("x").slice(0, 20) });
        await registry(a, `${base}-A`);

        const sameFamily = await attempt(() => registry(b, `${base}-B`));
        const otherPo = await attempt(() => registry(other, base));

        expect(sameFamily).toBeNull();
        expect(otherPo?.code).toBe(UNIQUE_VIOLATION);
        expect(otherPo?.message).toContain("Nomor PO sudah dipakai");
    });

    test("refuses a number of the same series for a PO outside the split family", async () => {
        const base = "POL20261205002";
        const a = await newPo({ po_number: `${base}-A`, split_base_number: base, split_suffix: "A" });
        const outsider = await newPo({ po_number: uniq("y").slice(0, 20), split_base_number: "POL20261205999", split_suffix: "A" });
        await registry(a, `${base}-A`);

        const refused = await attempt(() => registry(outsider, `${base}-B`));

        expect(refused?.code).toBe(UNIQUE_VIOLATION);
        expect(refused?.message).toContain("Nomor PO sudah dipakai");
    });
});

describe("purchase_order_changes_draft_row_check (BR19, BR26)", () => {
    test.each(NEW_CHANGE_TYPES)("refuses %s with a po_item_id", async (type) => {
        const po = await newPo();

        await expectRefused(() => insertChange(po, type, { po_item_id: randomUUID() }), CHECK_VIOLATION, "purchase_order_changes_draft_row_check");
    });

    test.each(NEW_CHANGE_TYPES)("accepts %s without a po_item_id", async (type) => {
        const po = await newPo();

        await insertChange(po, type);
    });

    test.each([...PU2_CHANGE_TYPES.filter((type) => type !== "SUPPLIER_CHANGED"), "DRAFT_CREATED"])("keeps refusing %s with a po_item_id", async (type) => {
        const po = await newPo();

        await expectRefused(() => insertChange(po, type, { po_item_id: randomUUID() }), CHECK_VIOLATION, "purchase_order_changes_draft_row_check");
    });

    test.each(OLD_CHANGE_TYPES)("still inserts the old type %s", async (type) => {
        const po = await newPo();

        await insertChange(po, type, { po_item_id: ["DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED"].includes(type) ? null : randomUUID() });
    });

    test.each(PU2_CHANGE_TYPES)("still inserts the PU2 type %s", async (type) => {
        const po = await newPo();

        await insertChange(po, type, { reason: "supplier note" });
    });

    test("keeps the supplier note rule: SUPPLIER_CHANGED without a reason fails purchase_order_changes_supplier_note_check", async () => {
        const po = await newPo();

        await expectRefused(() => insertChange(po, "SUPPLIER_CHANGED", { reason: null }), CHECK_VIOLATION, "purchase_order_changes_supplier_note_check");
        await expectRefused(() => insertChange(po, "SUPPLIER_CHANGED", { reason: "   " }), CHECK_VIOLATION, "purchase_order_changes_supplier_note_check");
    });
});

describe("recommendation_unit_events_po_event_check (BR19)", () => {
    test.each(NEW_EVENT_TYPES)("refuses %s without po_slug", async (type) => {
        await expectRefused(() => insertEvent(type, { ...PO_EVENT, po_slug: null }), CHECK_VIOLATION, "recommendation_unit_events_po_event_check");
    });

    test.each(NEW_EVENT_TYPES)("refuses %s with a work_order_id", async (type) => {
        await expectRefused(() => insertEvent(type, { ...PO_EVENT, work_order_id: 1 }), CHECK_VIOLATION, "recommendation_unit_events_po_event_check");
    });

    test.each(NEW_EVENT_TYPES)("accepts %s with the PO copy and no work order", async (type) => {
        await insertEvent(type, PO_EVENT);
    });

    test.each(PU2_EVENT_TYPES)("keeps the PU2 type %s: refused without po_slug, accepted with the PO copy", async (type) => {
        await expectRefused(() => insertEvent(type, { ...PO_EVENT, po_slug: null }), CHECK_VIOLATION, "recommendation_unit_events_po_event_check");
        await insertEvent(type, PO_EVENT);
    });

    test.each(OLD_EVENT_TYPES)("still inserts the old type %s", async (type) => {
        await insertEvent(type, PO_EVENT);
    });

    test.each(MOVE_EVENT_TYPES)("still inserts the move type %s without the PO copy", async (type) => {
        await insertEvent(type, { work_order_id: 1 });
    });
});

describe("po_work_order_allocations_line_recommendation_key (PU2 D2)", () => {
    const allocation = (line: string, workOrder: number, signOff: string | null): Promise<void> =>
        withoutForeignKeys(() =>
            insertRow(client, "po_work_order_allocations", {
                id: randomUUID(),
                work_order_id: workOrder,
                po_item_id: line,
                allocated_qty: 1,
                created_by: "pu3@test.local",
                ...(signOff ? { recommendation_sign_off_id: signOff, work_order_priority: "PRIORITY" } : {}),
            }),
        );

    test("refuses a second Recommendation allocation of one line", async () => {
        const line = randomUUID();
        const first = next();
        await allocation(line, first, "pu3-sign-off");

        await expectRefused(() => allocation(line, first + 1000, "pu3-sign-off"), UNIQUE_VIOLATION, "po_work_order_allocations_line_recommendation_key");
    });

    test("accepts a Recommendation allocation next to a manual allocation of the same line", async () => {
        const line = randomUUID();
        const first = next() + 2000;
        await allocation(line, first, "pu3-sign-off");

        await allocation(line, first + 1, null);
    });
});
