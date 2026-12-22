import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    isPrismaCheckViolationOn,
    isPrismaLockConflictError,
    isPrismaSerializationError,
    isPrismaTransactionStartTimeout,
    isPrismaUniqueViolationOn,
} from "../../lib/prisma-errors.js";

const START_TIMEOUT_MESSAGE = "Transaction API error: Unable to start a transaction in the given time.";
const EXPIRY_MESSAGE = "Transaction API error: A commit cannot be executed on an expired transaction. The timeout for this transaction was 50 ms, however 60 ms passed since the start of the transaction.";

const knownError = (code: string, message = START_TIMEOUT_MESSAGE, meta?: Record<string, unknown>) =>
    new Prisma.PrismaClientKnownRequestError(message, {
        code,
        clientVersion: Prisma.prismaVersion.client,
        meta,
    });

describe("isPrismaTransactionStartTimeout", () => {
    test("is true for P2028 (no pool connection within maxWait)", () => {
        expect(isPrismaTransactionStartTimeout(knownError("P2028"))).toBe(true);
    });

    test("is true for P2028 with empty meta and the start-timeout message (pool probe shape)", () => {
        expect(isPrismaTransactionStartTimeout(knownError("P2028", START_TIMEOUT_MESSAGE, {}))).toBe(true);
    });

    test("is false for P2028 of an expired transaction at commit", () => {
        const expired = knownError("P2028", EXPIRY_MESSAGE, { operation: "commit", timeout: 50, timeTaken: 60 });
        expect(isPrismaTransactionStartTimeout(expired)).toBe(false);
    });

    test("is false for other Prisma codes and plain errors", () => {
        expect(isPrismaTransactionStartTimeout(knownError("P2002"))).toBe(false);
        expect(isPrismaTransactionStartTimeout(new Error("P2028"))).toBe(false);
        expect(isPrismaTransactionStartTimeout(null)).toBe(false);
    });
});

describe("isPrismaSerializationError", () => {
    test("is true for P2034 and for a raw query P2010 whose PostgreSQL code is 40001 or 40P01", () => {
        expect(isPrismaSerializationError(knownError("P2034", "write conflict"))).toBe(true);
        for (const originalCode of ["40001", "40P01"]) {
            expect(isPrismaSerializationError(knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode } } }))).toBe(true);
        }
    });

    test("is false for another raw query failure", () => {
        expect(isPrismaSerializationError(knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode: "23505" } } }))).toBe(false);
    });
});

describe("isPrismaLockConflictError", () => {
    test("is true for P2034 and for a raw query P2010 whose PostgreSQL code is 40001 or 40P01", () => {
        expect(isPrismaLockConflictError(knownError("P2034", "write conflict"))).toBe(true);
        for (const originalCode of ["40001", "40P01"]) {
            expect(isPrismaLockConflictError(knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode } } }))).toBe(true);
        }
    });

    test("is false for P2028, another raw query failure, and plain errors", () => {
        expect(isPrismaLockConflictError(knownError("P2028", EXPIRY_MESSAGE, { operation: "commit", timeout: 50, timeTaken: 60 }))).toBe(false);
        expect(isPrismaLockConflictError(knownError("P2028"))).toBe(false);
        expect(isPrismaLockConflictError(knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode: "23505" } } }))).toBe(false);
        expect(isPrismaLockConflictError(new Error("40P01"))).toBe(false);
    });
});


describe("isPrismaCheckViolationOn", () => {
    // Shape read from a real trigger refusal (probe 2026-11-11): ORM writes answer P2039, raw queries P2010.
    const checkViolation = (code: string, originalMessage: string) =>
        knownError(code, "Invalid invocation", { driverAdapterError: { cause: { originalCode: "23514", originalMessage } } });

    test("is true for a check_violation of the named constraint from an ORM write or a raw query", () => {
        for (const code of ["P2039", "P2010"]) {
            expect(isPrismaCheckViolationOn(checkViolation(code, "fg_rm_pair_invariant: paired RM x is is_others"), "fg_rm_pair_invariant")).toBe(true);
        }
    });

    test("is false for another constraint, another SQLSTATE, and plain errors", () => {
        expect(isPrismaCheckViolationOn(checkViolation("P2039", "purchase_order_charge_choice_check: PO x"), "fg_rm_pair_invariant")).toBe(false);
        const unique = knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode: "23505", originalMessage: "fg_rm_pair_invariant: x" } } });
        expect(isPrismaCheckViolationOn(unique, "fg_rm_pair_invariant")).toBe(false);
        expect(isPrismaCheckViolationOn(new Error("fg_rm_pair_invariant: x"), "fg_rm_pair_invariant")).toBe(false);
        expect(isPrismaCheckViolationOn(null, "fg_rm_pair_invariant")).toBe(false);
    });

    // Shape read from a real table CHECK refusal (probe 2026-12-22, adapter-pg): SQLSTATE 23514 and the PostgreSQL message; no
    // constraint field. lc_messages translates the words and, in some languages, the quotes (BE-SEC-02).
    const TABLE_CHECK = "items_special_test_required_purchasable_check";
    const tableCheck = (code: string, originalMessage: string) =>
        knownError(code, "Invalid invocation", { driverAdapterError: { cause: { originalCode: "23514", originalMessage, kind: "postgres" } } });
    const TABLE_CHECK_MESSAGES: ReadonlyArray<[string, string]> = [
        ["English", `new row for relation "items" violates check constraint "${TABLE_CHECK}"`],
        ["German", `neue Zeile für Relation »items« verletzt Check-Constraint »${TABLE_CHECK}«`],
        ["French", `la nouvelle ligne de la relation « items » viole la contrainte de vérification « ${TABLE_CHECK} »`],
    ];

    for (const [language, message] of TABLE_CHECK_MESSAGES) {
        test(`is true for a table CHECK violation of the named constraint in ${language}, from an ORM write or a raw query`, () => {
            for (const code of ["P2039", "P2010"]) {
                expect(isPrismaCheckViolationOn(tableCheck(code, message), TABLE_CHECK)).toBe(true);
            }
        });
    }

    test("is false for a table CHECK violation of a longer or other constraint name, or another SQLSTATE", () => {
        for (const [, message] of TABLE_CHECK_MESSAGES) {
            expect(isPrismaCheckViolationOn(tableCheck("P2010", message), "items_special_test_required_purchasable")).toBe(false);
            expect(isPrismaCheckViolationOn(tableCheck("P2010", message), "items_plan_purchase_fg_check")).toBe(false);
        }
        const longer = tableCheck("P2010", `new row for relation "items" violates check constraint "${TABLE_CHECK}_v2"`);
        expect(isPrismaCheckViolationOn(longer, TABLE_CHECK)).toBe(false);
        const notCheck = knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode: "23505", originalMessage: TABLE_CHECK_MESSAGES[0]![1] } } });
        expect(isPrismaCheckViolationOn(notCheck, TABLE_CHECK)).toBe(false);
    });

    // A deferred trigger refuses at COMMIT: adapter-pg throws the raw DriverAdapterError, not a Prisma error.
    const commitViolation = (originalCode: string, message: string) =>
        new Error(message, { cause: { originalCode } });

    test("is true for a commit-time check_violation whose message starts with the named constraint", () => {
        expect(isPrismaCheckViolationOn(commitViolation("23514", "item_suppliers_one_preferred_check: item x"), "item_suppliers_one_preferred_check")).toBe(true);
    });

    test("is false for a commit-time check_violation of another constraint or another SQLSTATE", () => {
        expect(isPrismaCheckViolationOn(commitViolation("23514", "purchase_order_charge_choice_check: PO x"), "item_suppliers_one_preferred_check")).toBe(false);
        expect(isPrismaCheckViolationOn(commitViolation("23505", "item_suppliers_one_preferred_check: item x"), "item_suppliers_one_preferred_check")).toBe(false);
    });

    test("is false for a plain Error that only carries the constraint prefix", () => {
        expect(isPrismaCheckViolationOn(new Error("item_suppliers_one_preferred_check: item x"), "item_suppliers_one_preferred_check")).toBe(false);
    });
});

describe("isPrismaUniqueViolationOn", () => {
    // Shapes read from real refusals (probe 2026-12-19, adapter-pg): an ORM write answers P2002 with modelName, a raw query
    // P2010. Both keep SQLSTATE 23505 and the PostgreSQL message, which names the index; meta keeps only its columns.
    const englishMessage = (index: string) => `duplicate key value violates unique constraint "${index}"`;
    const uniqueViolation = (code: string, index: string, fields: string[], originalMessage = englishMessage(index)) =>
        knownError(code, "Invalid invocation", {
            ...(code === "P2002" && { modelName: "QCLot" }),
            driverAdapterError: {
                name: "DriverAdapterError",
                cause: { originalCode: "23505", originalMessage, kind: "UniqueConstraintViolation", constraint: { fields } },
            },
        });
    const ITEM_BATCH = "qc_lots_item_supplier_batch_key";
    // lc_messages of the server translates the text and, in some languages, the quotes around the index name (BE1-06).
    const TRANSLATED: ReadonlyArray<[string, string]> = [
        ["German", `doppelter Schlüsselwert verletzt Unique-Constraint »${ITEM_BATCH}«`],
        ["French", `la valeur d'une clé dupliquée rompt la contrainte unique « ${ITEM_BATCH} »`],
        ["Indonesian", `nilai kunci ganda melanggar batasan unik "${ITEM_BATCH}"`],
    ];

    test("is true for the named index from an ORM write or a raw query", () => {
        for (const code of ["P2002", "P2010"]) {
            expect(isPrismaUniqueViolationOn(uniqueViolation(code, ITEM_BATCH, ["incoming_item_id", "supplier_batch"]), ITEM_BATCH)).toBe(true);
        }
    });

    for (const [language, message] of TRANSLATED) {
        test(`is true for the named index in a server message in ${language}, from an ORM write or a raw query`, () => {
            for (const code of ["P2002", "P2010"]) {
                expect(isPrismaUniqueViolationOn(uniqueViolation(code, ITEM_BATCH, ["incoming_item_id", "supplier_batch"], message), ITEM_BATCH)).toBe(true);
            }
        });
    }

    test("is false for another index, a name that only starts the same, another SQLSTATE, and plain errors", () => {
        const audit = uniqueViolation("P2002", "qc_audit_events_idempotency_scope_idempotency_key_key", ["idempotency_scope", "idempotency_key"]);
        expect(isPrismaUniqueViolationOn(audit, ITEM_BATCH)).toBe(false);
        expect(isPrismaUniqueViolationOn(uniqueViolation("P2010", ITEM_BATCH, []), "qc_lots_item_supplier")).toBe(false);
        expect(isPrismaUniqueViolationOn(uniqueViolation("P2010", ITEM_BATCH, []), "lots_item_supplier_batch_key")).toBe(false);
        for (const [, message] of TRANSLATED) {
            expect(isPrismaUniqueViolationOn(uniqueViolation("P2002", ITEM_BATCH, [], message), "qc_lots_item_supplier")).toBe(false);
        }
        const check = knownError("P2010", "Raw query failed", { driverAdapterError: { cause: { originalCode: "23514", originalMessage: `duplicate key value violates unique constraint "${ITEM_BATCH}"` } } });
        expect(isPrismaUniqueViolationOn(check, ITEM_BATCH)).toBe(false);
        expect(isPrismaUniqueViolationOn(new Error(`unique constraint "${ITEM_BATCH}"`), ITEM_BATCH)).toBe(false);
        expect(isPrismaUniqueViolationOn(null, ITEM_BATCH)).toBe(false);
    });
});
