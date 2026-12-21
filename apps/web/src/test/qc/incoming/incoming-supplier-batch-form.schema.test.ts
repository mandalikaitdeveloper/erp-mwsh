import { describe, expect, it } from "vitest";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import {
  rematchSupplierBatchRows, SupplierBatchFormSchema, supplierBatchFieldOf, supplierBatchRows, toSupplierBatchCommand,
  type SupplierBatchFormValues,
} from "@/features/qc/incoming/incoming-supplier-batch-form.schema";
import { wireBatchIncoming, wireBatchLot, wireDecidedLot } from "../qc.fixtures";

// "Ubah Terima Fisik": one field per open lot, named as on the wire (FF02, FF03; final-decision BR41, BR42, BR44).
const incomingWith = (lots: readonly Record<string, unknown>[]) => ResponseQCIncomingSchema.parse(wireBatchIncoming(lots));
const line = (lot_slug: string, expected_supplier_batch: string | null, supplier_batch: string) => ({ lot_slug, expected_supplier_batch, supplier_batch });
const issues = (values: SupplierBatchFormValues) =>
  SupplierBatchFormSchema.safeParse(values).error?.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) ?? [];

describe("supplierBatchRows", () => {
  it("gives one row per open lot with its stored batch; a closed lot has no row (BR44)", () => {
    const incoming = incomingWith([
      wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2411" }), wireDecidedLot("lot-b", "LOT-B", { supplier_batch: "B-2410" }), wireBatchLot("lot-c", "LOT-C"),
    ]);

    expect(supplierBatchRows(incoming)).toEqual({ lots: [line("lot-a", "B-2411", "B-2411"), line("lot-c", null, "")] });
  });

  it("FE1-03 a kept attempt shows the batches it sent, also for a lot that closed since (DS-M07)", () => {
    const incoming = incomingWith([wireDecidedLot("lot-a", "LOT-A", { supplier_batch: "B3" }), wireBatchLot("lot-b", "LOT-B")]);

    expect(supplierBatchRows(incoming, { lots: [line("lot-a", "B1", "B2")] })).toEqual({ lots: [line("lot-a", "B1", "B2"), line("lot-b", null, "")] });
  });

  it("a kept attempt line with 'Tidak ada batch' keeps its mark and an empty batch field (BR61, DS-M07)", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A"), wireBatchLot("lot-b", "LOT-B")]);
    const attempt = { internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true as const }] };

    expect(supplierBatchRows(incoming, attempt)).toEqual({
      lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch: "", supplier_batch_absent: true }, line("lot-b", null, "")],
    });
  });
});

describe("rematchSupplierBatchRows", () => {
  it("FE1-03 after a sure refusal keeps the open rows by slug and drops a lot that closed", () => {
    const incoming = incomingWith([wireDecidedLot("lot-a", "LOT-A", { supplier_batch: "B3" }), wireBatchLot("lot-b", "LOT-B"), wireBatchLot("lot-c", "LOT-C")]);
    const shown = { lots: [line("lot-a", "B1", "B2"), line("lot-b", null, "B-2412")] };

    expect(rematchSupplierBatchRows(shown, incoming)).toEqual({ lots: [line("lot-b", null, "B-2412"), line("lot-c", null, "")] });
  });

  // F1 (r2): a fresh read without an active attempt matches the rows again, also while a field is typed.
  it("an untouched row takes the stored batch of a fresh read; a typed row keeps its entry and its start value", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2420" }), wireBatchLot("lot-b", "LOT-B", { supplier_batch: "B-2421" })]);
    const shown = { lots: [line("lot-a", "B-2410", "B-2410"), line("lot-b", "B-2411", "B-2412")] };

    expect(rematchSupplierBatchRows(shown, incoming)).toEqual({ lots: [line("lot-a", "B-2420", "B-2420"), line("lot-b", "B-2411", "B-2412")] });
  });

  it("gives the same values back when the read changes no row, so the form keeps its messages", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2410" }), wireBatchLot("lot-b", "LOT-B")]);
    const shown = { lots: [line("lot-a", "B-2410", "B-2410"), line("lot-b", null, "B-2412")] };

    expect(rematchSupplierBatchRows(shown, incoming)).toBe(shown);
  });
});

describe("SupplierBatchFormSchema", () => {
  it("AC52 refuses 101 characters and an emptied batch at the field of their row", () => {
    expect(issues({ lots: [line("lot-a", null, "B".repeat(101)), line("lot-b", "B-2412", "  ")] })).toEqual([
      { path: "lots.0.supplier_batch", message: "Batch supplier maksimal 100 karakter" },
      { path: "lots.1.supplier_batch", message: "Batch supplier wajib diisi" },
    ]);
  });

  it("AC52 an empty field of a lot without a batch is unchanged, so it passes (BR42)", () => {
    expect(issues({ lots: [line("lot-a", null, ""), line("lot-b", "B-2411", " B-2411 ")] })).toEqual([]);
  });

  it("AB22 refuses a NUL character at the field", () => {
    expect(issues({ lots: [line("lot-a", null, "B\u00002412")] }).map(({ path }) => path)).toEqual(["lots.0.supplier_batch"]);
  });
});

describe("toSupplierBatchCommand", () => {
  it("sends only the changed rows, trimmed, each with the batch that the dialog showed (L461)", () => {
    const values = { lots: [line("lot-a", "B-2411", "B-2411 "), line("lot-b", null, ""), line("lot-c", null, " B-2412 "), line("lot-d", "B-2410", "B-2413")] };

    expect(toSupplierBatchCommand(values)).toEqual({ lots: [line("lot-c", null, "B-2412"), line("lot-d", "B-2410", "B-2413")] });
  });
});

describe("supplierBatchFieldOf", () => {
  it("FE1-07 maps lots.0.supplier_batch of a request to the second row when the first row is unchanged", () => {
    const values = { lots: [line("lot-a", "B-2411", "B-2411"), line("lot-b", null, "B-2412")] };
    const fieldOf = supplierBatchFieldOf(values, toSupplierBatchCommand(values));

    expect(fieldOf("lots.0.supplier_batch")).toBe("lots.1.supplier_batch");
    expect(fieldOf("lots.1.supplier_batch")).toBeNull();
    expect(fieldOf("lots.0.lot_slug")).toBeNull();
  });

  it("a row of a lot that left the form maps to no field", () => {
    const fieldOf = supplierBatchFieldOf({ lots: [line("lot-b", null, "")] }, { lots: [line("lot-a", "B1", "B2")] });

    expect(fieldOf("lots.0.supplier_batch")).toBeNull();
  });
});
