import { describe, expect, test } from "vitest";
import { ResponseQCHandoverSchema, type ResponseQCHandoverDTO } from "@erp/shared/qc/handover/handover.schema";
import { buildHandoverItems, fractionalFgRows, handoverActions, handoverReceiptCheck, handoverRoute } from "@/features/qc/handover/handover-forms";
import { wireHandover } from "../qc.fixtures";

const handover = (overrides: Record<string, unknown> = {}): ResponseQCHandoverDTO =>
  ResponseQCHandoverSchema.parse({ ...wireHandover, ...overrides });

const ALL = new Set([
  "qc:handover:read", "qc:handover:write", "qc:handover:submit", "qc:handover:approve-qc", "qc:handover:approve-rm",
  "qc:handover:receive", "qc:handover:cancel", "qc:handover:reverse", "qc:handover:print",
]);
const holds = (keys: Set<string>) => (key: string) => keys.has(key);
const other = { id: "acc-2", email: "kepala@example.com" };
const creator = { id: "acc-1", email: "QC@example.com" };

const approval = (stage: "QC" | "RM", actorId: string, revision = 2, effective = true) => ({
  slug: `apv-${stage}-${revision}`,
  revision,
  stage,
  decision: "APPROVED",
  reason: null,
  actor: { id: actorId, email: `${actorId}@example.com`, name: actorId },
  created_at: "2026-10-18T11:00:00.000Z",
  effective,
});

describe("handoverActions", () => {
  test("the creator cannot approve or reject the own document; another holder of the stage key can", () => {
    const pending = handover({ status: "PENDING_QC_APPROVAL", pending_stage: "QC" });
    expect(handoverActions(pending, creator, holds(ALL))).toMatchObject({ approveQc: false, reject: false });
    expect(handoverActions(pending, other, holds(ALL))).toMatchObject({ approveQc: true, approveRm: false, reject: true });
  });

  test("RM approval needs the RM key and an actor other than the QC approver of the current revision", () => {
    const qcApprover = { id: "acc-3", email: "kqc@example.com" };
    const pending = handover({ status: "PENDING_RM_APPROVAL", pending_stage: "RM", approvals: [approval("QC", "acc-3")] });
    expect(handoverActions(pending, qcApprover, holds(ALL))).toMatchObject({ approveRm: false, reject: true });
    expect(handoverActions(pending, other, holds(ALL))).toMatchObject({ approveRm: true, approveQc: false });
    expect(handoverActions(pending, other, holds(new Set(["qc:handover:approve-qc"])))).toMatchObject({ approveRm: false, reject: false });
  });

  test("a QC approval of an older revision does not block the RM approver", () => {
    const pending = handover({ status: "PENDING_RM_APPROVAL", pending_stage: "RM", approvals: [approval("QC", "acc-3", 1, false)] });
    expect(handoverActions(pending, { id: "acc-3", email: "kqc@example.com" }, holds(ALL)).approveRm).toBe(true);
  });

  test("approval and physical receipt are separate actions", () => {
    const approved = handover({ status: "APPROVED", pending_stage: null });
    expect(handoverActions(approved, other, holds(ALL))).toMatchObject({ receive: true, approveQc: false, approveRm: false, reject: false, edit: true, cancel: true });
    const pending = handover({ status: "PENDING_RM_APPROVAL", pending_stage: "RM" });
    expect(handoverActions(pending, other, holds(ALL)).receive).toBe(false);
  });

  test("states follow the revise, submit, cancel, and reverse rules of the API", () => {
    const draft = handoverActions(handover({ status: "DRAFT", pending_stage: null }), creator, holds(ALL));
    expect(draft).toMatchObject({ edit: true, submit: true, cancel: true, receive: false, reverse: false });
    const rejected = handoverActions(handover({ status: "REJECTED", pending_stage: null }), creator, holds(ALL));
    expect(rejected).toMatchObject({ edit: true, submit: false, cancel: true });
    const received = handoverActions(handover({ status: "RECEIVED", pending_stage: null }), creator, holds(ALL));
    expect(received).toMatchObject({ edit: false, cancel: false, reverse: true, receive: false });
    for (const status of ["CANCELLED", "REVERSED"]) {
      const terminal = handoverActions(handover({ status, pending_stage: null }), creator, holds(ALL));
      expect(Object.entries(terminal).filter(([key, value]) => key !== "print" && value)).toEqual([]);
    }
  });

  test("print needs both read and print keys", () => {
    const doc = handover();
    expect(handoverActions(doc, other, holds(new Set(["qc:handover:read"]))).print).toBe(false);
    expect(handoverActions(doc, other, holds(new Set(["qc:handover:read", "qc:handover:print"]))).print).toBe(true);
  });
});

describe("handoverRoute", () => {
  const row = (source: string, destination: string) => ({ source_warehouse_slug: source, destination_warehouse_slug: destination });

  test("one QC warehouse and one RM destination for the whole document", () => {
    expect(handoverRoute([row("wh-qc", "wh-rm"), row("wh-qc", "wh-rm")])).toEqual({ source: "wh-qc", destination: "wh-rm" });
  });

  test("lots with another destination cannot join the document", () => {
    expect(handoverRoute([row("wh-qc", "wh-rm"), row("wh-qc", "wh-rm-2")])).toBeNull();
    expect(handoverRoute([row("wh-qc", "wh-rm"), row("wh-qc-2", "wh-rm")])).toBeNull();
    expect(handoverRoute([])).toBeNull();
  });
});

describe("buildHandoverItems", () => {
  test("sends lots with a quantity and keeps their versions", () => {
    const result = buildHandoverItems([
      { lot_slug: "lot-1", expected_lot_version: 2, qty: 40 },
      { lot_slug: "lot-2", expected_lot_version: 5, qty: null },
    ]);
    expect(result.items).toEqual([{ lot_slug: "lot-1", expected_lot_version: 2, qty: 40 }]);
    expect(result.wireRows).toEqual([0]);
  });
});

describe("fractionalFgRows", () => {
  test("README handover-to-fg BR6: flags a fractional quantity only on a lot that becomes FG", () => {
    const fg = { code: "KTL", name: "Kertas Tester" };
    expect(fractionalFgRows([
      { qty: 10.5, fg },
      { qty: 10.5, fg: null },
      { qty: 10, fg },
      { qty: null, fg },
    ])).toEqual([0]);
  });
});

describe("handoverReceiptCheck", () => {
  const item = (overrides: Record<string, unknown> = {}) => ({ ...wireHandover.items[0], ...overrides });
  const lot = (overrides: Record<string, unknown>) => ({ ...wireHandover.items[0].lot, ...overrides });

  test("stays the same for the same revision, destination, lots, and quantities", () => {
    // A new document version without a revision (for example a new attachment) keeps the physical check.
    expect(handoverReceiptCheck(handover({ version: 9, status: "APPROVED" }))).toBe(handoverReceiptCheck(handover()));
    expect(handoverReceiptCheck(handover({ items: [item({ lot: lot({ version: 7 }) })] }))).toBe(handoverReceiptCheck(handover()));
  });

  test("changes when the revision, the destination, a lot, or a quantity changes", () => {
    const base = handoverReceiptCheck(handover());
    expect(handoverReceiptCheck(handover({ revision: 3 }))).not.toBe(base);
    expect(handoverReceiptCheck(handover({ destination_warehouse: { slug: "wh-rm-2", name: "Gudang RM 2" } }))).not.toBe(base);
    expect(handoverReceiptCheck(handover({ items: [item({ lot: lot({ slug: "lot-2", lot_code: "LOT-0002" }) })] }))).not.toBe(base);
    expect(handoverReceiptCheck(handover({ items: [item({ qty: 39 })] }))).not.toBe(base);
    expect(handoverReceiptCheck(handover({ items: [item(), item({ slug: "hdo-item-2", lot: lot({ slug: "lot-2" }), qty: 1 })] }))).not.toBe(base);
  });
});
