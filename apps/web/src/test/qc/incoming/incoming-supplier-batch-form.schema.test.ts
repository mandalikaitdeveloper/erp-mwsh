import { describe, expect, it } from "vitest";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import {
  absentBatchNumberOf, canMarkAbsentBatch, rematchSupplierBatchRows, supplierBatchFieldOf, supplierBatchFormSchema, supplierBatchRows, toSupplierBatchCommand,
  type SupplierBatchFormValues,
} from "@/features/qc/incoming/incoming-supplier-batch-form.schema";
import { wireBatchIncoming, wireBatchLot, wireDecidedLot } from "../qc.fixtures";

// "Ubah Terima Fisik": one field per open lot, named as on the wire (FF02, FF03; final-decision BR41, BR42, BR44).
const incomingWith = (lots: readonly Record<string, unknown>[]) => ResponseQCIncomingSchema.parse(wireBatchIncoming(lots));
const line = (lot_slug: string, expected_supplier_batch: string | null, supplier_batch: string) => ({ lot_slug, expected_supplier_batch, supplier_batch });
const issues = (values: SupplierBatchFormValues, stored: string | null = null, receivedOn: string | null = null) =>
  supplierBatchFormSchema(stored, receivedOn).safeParse(values).error?.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })) ?? [];

describe("supplierBatchRows", () => {
  it("gives one row per open lot with its stored batch; a closed lot has no row (BR44)", () => {
    const incoming = incomingWith([
      wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2411" }), wireDecidedLot("lot-b", "LOT-B", { supplier_batch: "B-2410" }), wireBatchLot("lot-c", "LOT-C"),
    ]);

    expect(supplierBatchRows(incoming)).toEqual({ internal_batch_number: "", lots: [line("lot-a", "B-2411", "B-2411"), line("lot-c", null, "")] });
  });

  it("FE1-03 a kept attempt shows the batches it sent, also for a lot that closed since (DS-M07)", () => {
    const incoming = incomingWith([wireDecidedLot("lot-a", "LOT-A", { supplier_batch: "B3" }), wireBatchLot("lot-b", "LOT-B")]);

    expect(supplierBatchRows(incoming, { lots: [line("lot-a", "B1", "B2")] })).toEqual({ internal_batch_number: "", lots: [line("lot-a", "B1", "B2"), line("lot-b", null, "")] });
  });

  it("a kept attempt line with 'Tidak ada batch' keeps its mark and an empty batch field (BR61, DS-M07)", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A"), wireBatchLot("lot-b", "LOT-B")]);
    const attempt = { internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true as const }] };

    expect(supplierBatchRows(incoming, attempt)).toEqual({
      internal_batch_number: "SJ-2612-IMP-002",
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

    expect(toSupplierBatchCommand(values, null)).toEqual({ lots: [line("lot-c", null, "B-2412"), line("lot-d", "B-2410", "B-2413")] });
  });
});

describe("supplierBatchFieldOf", () => {
  it("FE1-07 maps lots.0.supplier_batch of a request to the second row when the first row is unchanged", () => {
    const values = { lots: [line("lot-a", "B-2411", "B-2411"), line("lot-b", null, "B-2412")] };
    const fieldOf = supplierBatchFieldOf(values, toSupplierBatchCommand(values, null));

    expect(fieldOf("lots.0.supplier_batch")).toBe("lots.1.supplier_batch");
    expect(fieldOf("lots.1.supplier_batch")).toBeNull();
    expect(fieldOf("lots.0.lot_slug")).toBeNull();
  });

  it("a row of a lot that left the form maps to no field", () => {
    const fieldOf = supplierBatchFieldOf({ lots: [line("lot-b", null, "")] }, { lots: [line("lot-a", "B1", "B2")] });

    expect(fieldOf("lots.0.supplier_batch")).toBeNull();
  });
});

// "Tidak ada batch" in Ubah Terima Fisik (final-decision BR61, BR62, change 2026-12-21).
describe("Tidak ada batch in Ubah Terima Fisik (BR61, BR62)", () => {
  const NUMBER = "SJ-2612-IMP-001";
  const marked = (lot_slug: string) => ({ lot_slug, expected_supplier_batch: null, supplier_batch: "", supplier_batch_absent: true });
  const internal = (lot_slug: string, absent = true, supplier_batch = "") =>
    ({ lot_slug, expected_supplier_batch: NUMBER, supplier_batch, supplier_batch_absent: absent, supplier_batch_internal: true });

  it("AC84 the checkbox belongs to an open lot without a batch or with the internal number, not to a lot with a supplier batch", () => {
    expect(canMarkAbsentBatch(line("lot-a", null, ""))).toBe(true);
    expect(canMarkAbsentBatch(internal("lot-b"))).toBe(true);
    expect(canMarkAbsentBatch(line("lot-c", "B-2411", "B-2411"))).toBe(false);
  });

  it("AC86 a lot with the internal number starts checked, with an empty batch field and the number as the shown batch", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A", { supplier_batch: NUMBER, supplier_batch_internal: true }), wireBatchLot("lot-b", "LOT-B")]);

    expect(supplierBatchRows(incoming)).toEqual({ internal_batch_number: "", lots: [internal("lot-a"), line("lot-b", null, "")] });
  });

  it("AC84 sends the checked lot with supplier_batch_absent and the trimmed first number of the Incoming", () => {
    const values = { internal_batch_number: " SJ-2612-IMP-002 ", lots: [marked("lot-a"), line("lot-b", "B-2411", "B-2411")] };

    expect(toSupplierBatchCommand(values, null)).toEqual({
      internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true }],
    });
  });

  it("AC85 an Incoming with a stored number sends the checked lot without a root number", () => {
    const command = toSupplierBatchCommand({ internal_batch_number: "", lots: [internal("lot-a"), marked("lot-b")] }, NUMBER);

    expect(command).toEqual({ lots: [{ lot_slug: "lot-b", expected_supplier_batch: null, supplier_batch_absent: true }] });
    expect(command).not.toHaveProperty("internal_batch_number");
    expect(issues({ internal_batch_number: "", lots: [internal("lot-a"), marked("lot-b")] }, NUMBER)).toEqual([]);
  });

  it("AC86 an unchecked lot with the internal number needs a batch: empty asks Batch supplier wajib diisi, B-2413 is sent", () => {
    expect(issues({ internal_batch_number: "", lots: [internal("lot-a", false)] }, NUMBER)).toEqual([
      { path: "lots.0.supplier_batch", message: "Batch supplier wajib diisi" },
    ]);
    expect(toSupplierBatchCommand({ internal_batch_number: "", lots: [internal("lot-a", false, " B-2413 ")] }, NUMBER)).toEqual({
      lots: [{ lot_slug: "lot-a", expected_supplier_batch: NUMBER, supplier_batch: "B-2413" }],
    });
  });

  it("a lot with the internal number that stays checked is unchanged and is not sent", () => {
    expect(toSupplierBatchCommand({ internal_batch_number: "", lots: [internal("lot-a")] }, NUMBER)).toEqual({});
  });

  it("AC84 a checked lot without a stored number needs Nomor internal; 101 characters are refused at that field", () => {
    expect(issues({ internal_batch_number: " ", lots: [marked("lot-a")] })).toEqual([
      { path: "internal_batch_number", message: "Nomor internal wajib diisi" },
    ]);
    expect(issues({ internal_batch_number: "S".repeat(101), lots: [marked("lot-a")] })).toEqual([
      { path: "internal_batch_number", message: "Batch supplier maksimal 100 karakter" },
    ]);
    // Without a checked lot the field is not shown, so its value is not checked.
    expect(issues({ internal_batch_number: "", lots: [line("lot-a", null, "B-2412")] })).toEqual([]);
  });

  it("refuses a typed batch equal to the number at its field: Batch sama dengan nomor internal", () => {
    expect(issues({ internal_batch_number: "SJ-2612-IMP-002", lots: [marked("lot-a"), line("lot-b", null, "SJ-2612-IMP-002")] })).toEqual([
      { path: "lots.1.supplier_batch", message: "Batch sama dengan nomor internal" },
    ]);
    expect(issues({ internal_batch_number: "", lots: [internal("lot-a", false, NUMBER)] }, NUMBER)).toEqual([
      { path: "lots.0.supplier_batch", message: "Batch sama dengan nomor internal" },
    ]);
  });

  it("a kept attempt with a stored-number lot replaced by a batch keeps the internal flag of the lot (BR62, DS-M07)", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A", { supplier_batch: NUMBER, supplier_batch_internal: true })]);
    const attempt = { lots: [{ lot_slug: "lot-a", expected_supplier_batch: NUMBER, supplier_batch: "B-2413" }] };

    expect(supplierBatchRows(incoming, attempt)).toEqual({
      internal_batch_number: "", lots: [{ lot_slug: "lot-a", expected_supplier_batch: NUMBER, supplier_batch: "B-2413", supplier_batch_internal: true }],
    });
  });

  // Review fe r2 F1 (BR60, DS-M07): the held number goes only on the lots that its attempt marked.
  it("the shown number of a checked lot: the sent number on a lot that the attempt marked, the stored batch on an untouched internal lot", () => {
    const OTHER = "SJ-2612-IMP-003";
    const attempt = { internal_batch_number: "SJ-2612-IMP-002", lots: [{ lot_slug: "lot-a", expected_supplier_batch: null, supplier_batch_absent: true as const }] };
    const untouched = { ...internal("lot-d"), expected_supplier_batch: OTHER };

    expect(absentBatchNumberOf(marked("lot-a"), attempt, "SJ-2612-IMP-002")).toBe("SJ-2612-IMP-002");
    expect(absentBatchNumberOf({ ...marked("lot-a"), supplier_batch_internal: true }, attempt, "SJ-2612-IMP-002")).toBe("SJ-2612-IMP-002");
    expect(absentBatchNumberOf(untouched, attempt, "SJ-2612-IMP-002")).toBe(OTHER);
    // Without an attempt: a new mark shows the number of the Incoming, an untouched internal lot its own batch.
    expect(absentBatchNumberOf(marked("lot-b"), undefined, "SJ-2612-IMP-004")).toBe("SJ-2612-IMP-004");
    expect(absentBatchNumberOf(untouched, undefined, "SJ-2612-IMP-004")).toBe(OTHER);
  });

  it("a fresh read keeps a checked row and the typed number (BR61)", () => {
    const incoming = incomingWith([wireBatchLot("lot-a", "LOT-A"), wireBatchLot("lot-b", "LOT-B")]);
    const shown = { internal_batch_number: "SJ-2612-IMP-002", lots: [marked("lot-a"), line("lot-b", null, "")] };

    expect(rematchSupplierBatchRows(shown, incoming)).toBe(shown);
  });

  it("QC_SUPPLIER_BATCH_DUPLICATE paths map by lot slug to the batch field, the checkbox, and the shown number field", () => {
    const values = { internal_batch_number: "SJ-2612-IMP-002", lots: [line("lot-a", "B-2411", "B-2411"), marked("lot-b"), line("lot-c", null, "B-2412")] };
    const fieldOf = supplierBatchFieldOf(values, toSupplierBatchCommand(values, null));

    expect(fieldOf("lots.0.supplier_batch_absent")).toBe("lots.1.supplier_batch_absent");
    expect(fieldOf("lots.1.supplier_batch")).toBe("lots.2.supplier_batch");
    expect(fieldOf("internal_batch_number")).toBe("internal_batch_number");
    // A path whose element is not shown goes to the form message (L541).
    expect(fieldOf("lots.0.supplier_batch")).toBeNull();
    expect(fieldOf("lots.1.supplier_batch_absent")).toBeNull();
    expect(supplierBatchFieldOf(values, toSupplierBatchCommand(values, NUMBER))("internal_batch_number")).toBeNull();
  });
});

// The replacement of an internal SJ number in Ubah Terima Fisik (final-decision BR68, BR69, change 2026-12-22).
describe("Nomor SJ asli in Ubah Terima Fisik (BR68, BR69)", () => {
  const INTERNAL = "SJ-2612-IMP-005";
  const RECEIVED_ON = "2026-12-22";
  const internalIncoming = (lots: readonly Record<string, unknown>[] = [wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2411" })]) =>
    ResponseQCIncomingSchema.parse({ ...wireBatchIncoming(lots), delivery_note_number: INTERNAL, delivery_note_date: RECEIVED_ON, delivery_note_number_internal: true, received_on: RECEIVED_ON });
  const sj = (delivery_note_number: string, delivery_note_date: string) => ({ expected_delivery_note_number: INTERNAL, delivery_note_number, delivery_note_date });
  const sjIssues = (value: ReturnType<typeof sj>) => issues({ lots: [], sj: value }, null, RECEIVED_ON);

  it("AC96 an internal SJ number gives two empty inputs with the number that the dialog showed; a real number gives none", () => {
    expect(supplierBatchRows(internalIncoming())).toEqual({ internal_batch_number: "", lots: [line("lot-a", "B-2411", "B-2411")], sj: sj("", "") });
    expect(supplierBatchRows(ResponseQCIncomingSchema.parse({ ...wireBatchIncoming(), delivery_note_number_internal: false }))).not.toHaveProperty("sj");
  });

  it("AC99 every lot decided: the SJ inputs stay, with no lot row", () => {
    expect(supplierBatchRows(internalIncoming([wireDecidedLot("lot-a", "LOT-A", { supplier_batch: "B-2411" })]))).toEqual({ internal_batch_number: "", lots: [], sj: sj("", "") });
  });

  it("a kept attempt shows the SJ number and date it sent, also when a read shows the real number since (DS-M07)", () => {
    const real = ResponseQCIncomingSchema.parse({ ...wireBatchIncoming(), delivery_note_number: "SJ/XII/778", delivery_note_number_internal: false });

    expect(supplierBatchRows(real, { sj: sj("SJ/XII/778", "2026-12-21") })).toMatchObject({ sj: sj("SJ/XII/778", "2026-12-21") });
  });

  it("AC97 a number without a date, a date without a number, the internal number, and a date after Tanggal terima are refused at their field", () => {
    expect(sjIssues(sj("SJ/XII/778", ""))).toEqual([{ path: "sj.delivery_note_date", message: "Tanggal SJ wajib diisi" }]);
    expect(sjIssues(sj(" ", "2026-12-21"))).toEqual([{ path: "sj.delivery_note_number", message: "Nomor SJ wajib diisi" }]);
    expect(sjIssues(sj(` ${INTERNAL} `, "2026-12-21"))).toEqual([{ path: "sj.delivery_note_number", message: "Nomor sama dengan nomor internal" }]);
    expect(sjIssues(sj("SJ/XII/778", "2026-12-23"))).toEqual([{ path: "sj.delivery_note_date", message: "Tanggal SJ tidak boleh setelah tanggal terima" }]);
    expect(sjIssues(sj("S".repeat(101), "2026-12-21"))).toEqual([{ path: "sj.delivery_note_number", message: "Nomor SJ maksimal 100 karakter" }]);
  });

  it("both inputs empty is no replacement; a valid pair on Tanggal terima passes", () => {
    expect(sjIssues(sj("", ""))).toEqual([]);
    expect(sjIssues(sj("SJ/XII/778", RECEIVED_ON))).toEqual([]);
  });

  // C8: both cases start from the lot of AC90, which holds the internal number and starts checked.
  const internalRow = (overrides: Record<string, unknown> = {}) => ({
    lot_slug: "lot-a", expected_supplier_batch: INTERNAL, supplier_batch: "", supplier_batch_absent: true, supplier_batch_internal: true, ...overrides,
  });

  it("AC100 an SJ-only change sends sj, trimmed, and no lots: the checked lot of AC90 stays as it is", () => {
    expect(toSupplierBatchCommand({ lots: [internalRow()], sj: sj(" SJ/XII/778 ", "2026-12-21") }, INTERNAL)).toEqual({ sj: sj("SJ/XII/778", "2026-12-21") });
  });

  it("AC101 the SJ number, its date, and the batch of the unchecked lot of AC90 go in one command, with the internal batch as expected; empty SJ inputs send no sj", () => {
    const unchecked = internalRow({ supplier_batch_absent: false, supplier_batch: " B-2411 " });
    const lots = [line("lot-a", INTERNAL, "B-2411")];

    expect(toSupplierBatchCommand({ lots: [unchecked], sj: sj("SJ/XII/778", "2026-12-21") }, INTERNAL)).toEqual({ sj: sj("SJ/XII/778", "2026-12-21"), lots });
    expect(toSupplierBatchCommand({ lots: [unchecked], sj: sj("", "") }, INTERNAL)).toEqual({ lots });
  });

  it("a fresh read keeps the SJ entry while the number is internal, and drops it after a replacement elsewhere", () => {
    const shown = { lots: [line("lot-a", "B-2411", "B-2411")], sj: sj("SJ/XII/778", "") };
    const real = ResponseQCIncomingSchema.parse({ ...wireBatchIncoming([wireBatchLot("lot-a", "LOT-A", { supplier_batch: "B-2411" })]), delivery_note_number: "SJ/XII/779", delivery_note_number_internal: false });

    expect(rematchSupplierBatchRows(shown, internalIncoming())).toBe(shown);
    expect(rematchSupplierBatchRows(shown, real)).toEqual({ lots: [line("lot-a", "B-2411", "B-2411")] });
    expect(rematchSupplierBatchRows({ lots: shown.lots }, internalIncoming())).toEqual({ lots: shown.lots, sj: sj("", "") });
  });

  it("QC_SJ_NUMBER_INTERNAL and STOCK_DATE_INVALID paths map to the SJ inputs only when the request sent sj", () => {
    const values = { lots: [line("lot-a", null, "B-2411")], sj: sj("SJ/XII/778", "2026-12-21") };
    const fieldOf = supplierBatchFieldOf(values, toSupplierBatchCommand(values, null));

    expect(fieldOf("sj.delivery_note_number")).toBe("sj.delivery_note_number");
    expect(fieldOf("sj.delivery_note_date")).toBe("sj.delivery_note_date");
    expect(fieldOf("lots.0.supplier_batch")).toBe("lots.0.supplier_batch");
    expect(supplierBatchFieldOf(values, { lots: [line("lot-a", null, "B-2411")] })("sj.delivery_note_number")).toBeNull();
  });
});
